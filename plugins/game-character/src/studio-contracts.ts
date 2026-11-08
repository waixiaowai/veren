/**
 * Contracts, made atomic: creating the draft, funding escrow, acceptance and the
 * terminal close all move money and the contract status inside one transaction, and
 * membership is re-checked on every write. The book owns the escrow account logic
 * only through `studio-escrow.ts`, so a settlement close and a direct reviewer close
 * release the same money with the same unique business keys.
 *
 * 原子化的合同：创建草稿、注资托管、接受与终局关闭都在同一事务内移动资金并写合同状态，每次写操作都重新校验
 * 成员资格。本簿只通过 `studio-escrow.ts` 使用托管账户逻辑，因此结算关闭与验收人直接关闭释放的是同一笔钱，
 * 并使用同一组唯一业务键。
 *
 * @module @veren/game-character/studio-contracts
 */

import type { DataSource, EntityManager } from '@veren/orm'
import { randomUUID } from 'node:crypto'
import { ContractSchema, SettlementSchema, type ContractEntity } from './entities.ts'
import { refuse } from './errors.ts'
import { recordCancellationWithin } from './settlement.ts'
import { BPS_TOTAL, escrowAccount, payoutWithin, refundWithin } from './studio-escrow.ts'
import { AtomicWriter } from './tx.ts'
import type { GameWallet } from './wallet.ts'

/** One contract's public shape. 一份合同的公开形状。 */
export interface ContractRow {
  readonly id: string
  readonly studioId: string
  readonly title: string
  readonly organizer: string
  readonly worker: string
  readonly reviewer: string
  readonly totalVc: number
  readonly workerBps: number
  readonly reviewerBps: number
  readonly status: 'draft' | 'funded' | 'accepted' | 'settled' | 'refunded' | 'cancelled'
}

/** What a caller supplies to create a contract. 创建合同时调用方提供的内容。 */
export interface ContractInput {
  readonly studioId: string
  readonly title: string
  readonly organizer: string
  readonly worker: string
  readonly reviewer: string
  readonly totalVc: number
  readonly workerBps: number
  readonly reviewerBps: number
}

/** Map one contract row onto the public shape. 把合同行映射为公开形状。 */
function toContract(row: ContractEntity): ContractRow {
  return {
    id: row.id, studioId: row.studio_id, title: row.title, organizer: row.organizer, worker: row.worker,
    reviewer: row.reviewer, totalVc: Number(row.total_vc), workerBps: Number(row.worker_bps),
    reviewerBps: Number(row.reviewer_bps), status: row.status as ContractRow['status'],
  }
}

/** The contract book over one source, wallet and membership check. 建在一个数据源、钱包与成员校验上的合同簿。 */
export class ContractBook {
  /** The atomic writer whose transactions wrap every contract money move. 包裹每次合同资金变动的原子写入器。 */
  readonly writer: AtomicWriter

  /**
   * @param source - the data source carrying the contract table.
   * @param wallet - the wallet used for escrow.
   * @param now - the clock, injectable for tests.
   * @param requireMember - re-reads studio membership before any contract write.
   * @param newId - the server-side id factory, injectable for tests.
   */
  constructor(
    readonly source: DataSource, wallet: GameWallet, readonly now: () => number = Date.now,
    private readonly requireMember: (studioId: string, personId: string) => Promise<void>,
    readonly newId: (prefix: string) => string = prefix => `${prefix}_${randomUUID()}`,
  ) {
    this.writer = new AtomicWriter(source, wallet, now)
  }

  /** Create one draft contract after checking parties, membership and splits. 校验收各方、成员与分成后创建草稿合同。 */
  async create(input: ContractInput, requestId: string): Promise<ContractRow> {
    this.assertParties(input)
    await this.requireMember(input.studioId, input.organizer)
    await this.requireMember(input.studioId, input.worker)
    await this.requireMember(input.studioId, input.reviewer)
    const result = await this.writer.run({
      businessKey: requestId, kind: 'contract-create',
      parts: [input.studioId, input.organizer, input.worker, input.reviewer, String(input.totalVc), String(input.workerBps), String(input.reviewerBps)],
      scope: `person:${input.organizer}`,
    }, async manager => {
      const row: ContractEntity = {
        id: this.newId('contract'), studio_id: input.studioId, title: input.title,
        organizer: input.organizer, worker: input.worker, reviewer: input.reviewer,
        total_vc: input.totalVc, worker_bps: input.workerBps, reviewer_bps: input.reviewerBps,
        status: 'draft', create_time: this.now(), update_time: this.now(),
      }
      await manager.getRepository(ContractSchema).save(row)
      return toContract(row)
    })
    return result.value
  }

  /** Refuse malformed parties and splits before any transaction opens. 在任何事务开启前拒绝畸形当事方与分成。 */
  private assertParties(input: ContractInput): void {
    if (input.worker === input.reviewer || input.organizer === input.worker || input.organizer === input.reviewer) {
      throw refuse('GAME_INVALID_INPUT', 'organizer, worker and reviewer must be different people')
    }
    if (!Number.isSafeInteger(input.totalVc) || input.totalVc <= 0) throw refuse('GAME_INVALID_INPUT', 'a contract needs a positive total')
    if (input.workerBps < 0 || input.reviewerBps < 0 || input.workerBps + input.reviewerBps > BPS_TOTAL) {
      throw refuse('GAME_INVALID_INPUT', 'splits must be non-negative basis points and add up to at most 10000')
    }
  }

  /** Fund one draft contract from the organizer into escrow, atomically. 组织者把草稿合同资金原子地转入托管。 */
  async fund(contractId: string, actor: string, requestId: string): Promise<ContractRow> {
    return await this.transition(contractId, actor, 'draft', 'funded', `contract-fund:${requestId}`, async (manager, row) => {
      await this.writer.payWithin(manager, actor, escrowAccount(contractId), Number(row.total_vc), `contract:${contractId}:fund`, contractId)
    }, row => row.organizer === actor, 'only the organizer funds the contract')
  }

  /** Mark one funded contract accepted by its named worker. 由指定执行者接取已注资合同。 */
  async accept(contractId: string, worker: string): Promise<ContractRow> {
    return await this.transition(contractId, worker, 'funded', 'accepted', '', async () => {}, row => row.worker === worker, 'only the named worker accepts the contract')
  }

  /** Settle one accepted contract atomically: splits, refund or remainder and status together. 原子结算一份已接受合同：分成、退款或余款与状态一起完成。 */
  async settle(contractId: string, reviewer: string, success: boolean, requestId: string): Promise<ContractRow> {
    const result = await this.writer.run({
      businessKey: `contract-settle:${requestId}`, kind: 'contract-transition',
      parts: [contractId, reviewer, success ? 'settled' : 'refunded'], scope: `person:${reviewer}`,
    }, async manager => {
      await this.settleWithin(manager, contractId, reviewer, success)
      const row = await manager.getRepository(ContractSchema).findOneBy({ id: contractId })
      if (row === undefined) throw refuse('GAME_NOT_FOUND', `no contract ${contractId}`, { contractId })
      return toContract(row)
    })
    return result.value
  }

  /**
   * Close one accepted contract inside the caller's transaction: the escrow splits
   * or refund and the terminal status commit together. Must run inside a transaction,
   * so a settlement ledger row and the contract close are atomic.
   * 在调用方的事务内关闭一份已接受合同：托管分成或退款与终局状态一起提交。必须在事务内运行，从而让结算账本行
   * 与合同关闭原子化。
   * @param manager - the caller's transaction, never the global manager.
   * @param contractId - the contract to close.
   * @param reviewer - the named reviewer the contract authorises to close it.
   * @param success - whether the work passed verification.
   */
  async settleWithin(manager: EntityManager, contractId: string, reviewer: string, success: boolean): Promise<void> {
    const row = await manager.getRepository(ContractSchema).findOneBy({ id: contractId })
    if (row === undefined) throw refuse('GAME_NOT_FOUND', `no contract ${contractId}`, { contractId })
    if (row.reviewer !== reviewer) throw refuse('GAME_NOT_OWNER', 'only the named reviewer settles the contract', { contractId, actor: reviewer })
    if (row.status !== 'accepted') throw refuse('GAME_ALREADY_SETTLED', `contract ${contractId} is ${row.status}`, { contractId })
    if (success) await payoutWithin(this.writer, manager, row)
    else await refundWithin(this.writer, manager, row)
    const update = await manager.update(ContractSchema, { id: contractId, status: 'accepted' }, {
      status: success ? 'settled' : 'refunded', update_time: this.now(),
    })
    if (update.affected !== 1) throw refuse('GAME_ALREADY_SETTLED', `contract ${contractId} was settled by another writer`, { contractId })
  }

  /** Read one contract. 读一份合同。 */
  async get(contractId: string): Promise<ContractRow | undefined> {
    const row = await this.source.manager.getRepository(ContractSchema).findOneBy({ id: contractId })
    return row === undefined ? undefined : toContract(row)
  }

  /**
   * Cancel one funded or accepted contract before any delivery: the whole escrow
   * returns to the organizer, the status becomes `cancelled` and a cancellation fact
   * is appended in the same transaction. A settled contract refuses cancellation, so a
   * player command can never delete real work.
   * 在任何交付之前取消一份已注资或已接受合同：整笔托管退回组织者，状态变 `cancelled`，并在同一事务内追加
   * 取消事实。已结算合同拒绝取消，玩家命令绝不删除真实成果。
   * @param contractId - the contract to cancel.
   * @param organizer - the organizer, the only party allowed to cancel.
   * @param reason - why the player cancelled.
   * @returns the cancelled contract; a repeated cancel returns it unchanged.
   */
  async cancel(contractId: string, organizer: string, reason: string, goalId = ''): Promise<ContractRow> {
    const result = await this.writer.run({
      businessKey: `cancel-contract:${contractId}:${organizer}`, kind: 'contract-cancel',
      parts: [contractId, organizer], scope: `person:${organizer}`,
    }, async manager => await this.cancelCore(manager, contractId, organizer, reason, goalId))
    return result.value
  }

  /** The transaction body of one contract cancellation. 一次合同取消的事务体。 */
  private async cancelCore(
    manager: EntityManager, contractId: string, organizer: string, reason: string, goalId: string,
  ): Promise<ContractRow> {
    const row = await manager.getRepository(ContractSchema).findOneBy({ id: contractId })
    if (row === undefined) throw refuse('GAME_NOT_FOUND', `no contract ${contractId}`, { contractId })
    if (row.organizer !== organizer) throw refuse('GAME_NOT_OWNER', `only the organizer cancels contract ${contractId}`, { contractId, actor: organizer })
    if (row.status === 'cancelled') return toContract(row)
    if (row.status !== 'funded' && row.status !== 'accepted') {
      throw refuse('GAME_CONFLICT', `contract ${contractId} is ${row.status} and cannot be cancelled`, { contractId })
    }
    const settled = await manager.getRepository(SettlementSchema).findOneBy({ kind: 'contract', business_id: contractId })
    if (settled !== undefined) throw refuse('GAME_CONFLICT', `contract ${contractId} already has a delivery`, { contractId })
    await refundWithin(this.writer, manager, row)
    const update = await manager.update(ContractSchema, { id: contractId, status: row.status }, {
      status: 'cancelled', update_time: this.now(),
    })
    if (update.affected !== 1) throw refuse('GAME_CONFLICT', `contract ${contractId} was closed by another writer`, { contractId })
    await recordCancellationWithin(manager, { kind: 'contract', businessId: contractId, actor: organizer, reason, goalId })
    return toContract({ ...row, status: 'cancelled', update_time: this.now() })
  }

  /** List one studio's contracts. 列一个工作室的合同。 */
  async list(studioId: string): Promise<readonly ContractRow[]> {
    const rows = await this.source.manager.getRepository(ContractSchema).findBy({ studio_id: studioId })
    return rows.map(toContract).sort((left, right) => left.id.localeCompare(right.id))
  }

  /** Run one contract state change and its money moves inside one transaction. 在一个事务内执行合同状态变更及其资金动作。 */
  private async transition(
    contractId: string, actor: string, from: ContractEntity['status'], to: ContractEntity['status'],
    businessKey: string, money: (manager: EntityManager, row: ContractEntity) => Promise<void>,
    allow: (row: ContractEntity) => boolean, refusal: string,
  ): Promise<ContractRow> {
    const result = await this.writer.run({
      businessKey, kind: 'contract-transition', parts: [contractId, actor, to], scope: `person:${actor}`,
    }, async manager => {
      const repo = manager.getRepository(ContractSchema)
      const row = await repo.findOneBy({ id: contractId })
      if (row === undefined) throw refuse('GAME_NOT_FOUND', `no contract ${contractId}`, { contractId })
      if (!allow(row)) throw refuse('GAME_NOT_OWNER', refusal, { contractId, actor })
      if (row.status !== from) throw refuse('GAME_CONFLICT', `contract ${contractId} is ${row.status}`, { contractId })
      await money(manager, row)
      const next = { ...row, status: to, update_time: this.now() }
      await repo.save(next)
      return toContract(next)
    })
    return result.value
  }
}
