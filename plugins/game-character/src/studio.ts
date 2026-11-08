/**
 * Studios, made atomic: membership and roles are re-checked on every write, a
 * studio's public money moves inside the writer's transaction, and
 * a decision pays out and closes together. Contracts live in `studio-contracts.ts`;
 * this book only delegates to them so callers keep one studio surface.
 *
 * 原子化的工作室：每次写操作都重新校验成员资格与角色，工作室的公共资金在写入器事务内变动，决议的付款
 * 与关闭一起完成。合同位于 `studio-contracts.ts`；本簿只做委派，使调用方仍只面对一个工作室接口。
 *
 * @module @veren/game-character/studio
 */

import type { DataSource } from '@veren/orm'
import { randomUUID } from 'node:crypto'
import {
  StudioDecisionSchema, StudioMemberSchema, StudioSchema,
  type StudioDecisionEntity, type StudioEntity,
} from './entities.ts'
import { refuse } from './errors.ts'
import type { IdentityBook } from './identity.ts'
import { ContractBook, type ContractInput, type ContractRow } from './studio-contracts.ts'
import { AtomicWriter } from './tx.ts'
import type { GameWallet } from './wallet.ts'

export { BPS_TOTAL, escrowAccount } from './studio-escrow.ts'
export type { ContractInput, ContractRow } from './studio-contracts.ts'

/** One studio's public shape. 一个工作室的公开形状。 */
export interface StudioRow {
  readonly id: string
  readonly name: string
  readonly owner: string
}

/** One decision's public shape. 一条决议的公开形状。 */
export interface DecisionRow {
  readonly id: string
  readonly studioId: string
  readonly title: string
  readonly proposer: string
  readonly amount: number
  readonly recipient: string
  readonly status: 'proposed' | 'executed' | 'rejected'
  readonly approver: string
}

/** The public wallet account of one studio. 一个工作室的公共钱包账户。 */
export function studioAccount(studioId: string): string {
  return `studio:${studioId}`
}

/** Map one decision row onto the public shape. 把决议行映射为公开形状。 */
function toDecision(row: StudioDecisionEntity): DecisionRow {
  return {
    id: row.id, studioId: row.studio_id, title: row.title, proposer: row.proposer,
    amount: Number(row.amount), recipient: row.recipient,
    status: row.status as DecisionRow['status'], approver: row.approver,
  }
}

/** The studio book over one data source and wallet. 建在一个数据源与钱包上的工作室簿。 */
export class StudioBook {
  /** The atomic writer whose transactions wrap every public money move. 包裹每次公共资金变动的原子写入器。 */
  readonly writer: AtomicWriter
  /** The contract book, sharing this book's membership check. 共享本簿成员校验的合同簿。 */
  readonly contracts: ContractBook

  /**
   * @param source - the data source carrying the studio and contract tables.
   * @param wallet - the wallet used for escrow and payouts.
   * @param now - the clock, injectable for tests.
   * @param newId - the server-side id factory, injectable for tests.
   * @param identities - the host identity reader; when present, every named party
   *   must exist and still be in service. 宿主身份读取器；存在时，每个被点名的人都必须存在且仍在岗。
   */
  constructor(
    readonly source: DataSource, readonly wallet: GameWallet, readonly now: () => number = Date.now,
    readonly newId: (prefix: string) => string = prefix => `${prefix}_${randomUUID()}`,
    private readonly identities?: IdentityBook,
  ) {
    this.writer = new AtomicWriter(source, wallet, now)
    this.contracts = new ContractBook(source, wallet, now, async (studioId, personId) => {
      await this.requireParticipantInSource(studioId, personId)
    }, newId)
  }

  /** Create one studio with its owner as the first member. 创建一个工作室，所有者即首位成员。 */
  async createStudio(owner: string, name: string, requestId: string): Promise<{ readonly studio: StudioEntity; readonly members: readonly string[] }> {
    if (owner.trim() === '') throw refuse('GAME_INVALID_INPUT', 'a studio needs an owner')
    if (name.trim() === '') throw refuse('GAME_INVALID_INPUT', 'a studio needs a name')
    const result = await this.writer.run({ businessKey: requestId, kind: 'studio-create', parts: [owner, name], scope: `person:${owner}` }, async manager => {
      const studio: StudioEntity = { id: this.newId('studio'), name, owner_person: owner, create_time: this.now() }
      await manager.getRepository(StudioSchema).save(studio)
      await manager.getRepository(StudioMemberSchema).save({ studio_id: studio.id, person_id: owner, role: 'owner' })
      return { studio, members: [owner] }
    })
    return result.value
  }

  /** Add one member; only the studio owner may do it, and the person must be in service. 添加成员；只有工作室所有者可以，且此人必须在岗。 */
  async addMember(studioId: string, actor: string, personId: string, role: string): Promise<void> {
    await this.requireRole(studioId, actor, ['owner'])
    if (!['worker', 'reviewer', 'member'].includes(role)) throw refuse('GAME_INVALID_INPUT', `role must be worker, reviewer or member`, { role })
    if (personId.trim() === '') throw refuse('GAME_INVALID_INPUT', 'a member needs a person id')
    await this.requireInService(personId)
    await this.source.manager.getRepository(StudioMemberSchema).save({ studio_id: studioId, person_id: personId, role })
  }

  /** List studios, optionally owned by one person. 列出工作室，可按所有者过滤。 */
  async listStudios(owner?: string): Promise<readonly StudioRow[]> {
    const rows = await this.source.manager.getRepository(StudioSchema).find()
    return rows
      .map(row => ({ id: row.id, name: row.name, owner: row.owner_person }))
      .filter(row => owner === undefined || owner === '' || row.owner === owner)
      .sort((left, right) => left.name.localeCompare(right.name))
  }

  /** List every member of one studio. 列出一个工作室的全部成员。 */
  async listMembers(studioId: string): Promise<readonly { readonly personId: string; readonly role: string }[]> {
    const rows = await this.source.manager.getRepository(StudioMemberSchema).findBy({ studio_id: studioId })
    return rows.map(row => ({ personId: row.person_id, role: row.role }))
  }

  /** Read the public wallet balance of one studio. 读一个工作室的公共钱包余额。 */
  async studioWallet(studioId: string): Promise<number> {
    return (await this.wallet.balanceOf(studioAccount(studioId))).available
  }

  /** Contribute VC into the studio's public wallet, atomically per request. 向工作室公共钱包出资，按请求原子。 */
  async contribute(studioId: string, personId: string, amount: number, requestId: string): Promise<number> {
    if (!Number.isSafeInteger(amount) || amount <= 0) throw refuse('GAME_INVALID_INPUT', 'amount must be a positive integer')
    await this.requireMemberInSource(studioId, personId)
    await this.writer.run({ businessKey: requestId, kind: 'studio-contribute', parts: [studioId, personId, String(amount)], scope: `person:${personId}` }, async manager => {
      await this.writer.payWithin(manager, personId, studioAccount(studioId), amount, `studio:${studioId}:${personId}:${requestId}`, studioId)
      return amount
    })
    return await this.studioWallet(studioId)
  }

  /**
   * Read the studio's shared stock. The material/equipment stock economy was retired in
   * Phase C2, so this always answers with an empty map; the legacy game_studio_assets rows
   * stay in existing databases as read-only history.
   * * 读工作室共享库存。材料/装备库存经济已在 Phase C2 退役，因此这里始终返回空映射；旧 game_studio_assets 行
   * 作为只读历史留在既有数据库中。
   */
  async studioStock(studioId: string): Promise<Readonly<Record<string, number>>> {
    void studioId
    return {}
  }

  /** Propose one public-spending decision; any member may propose. 提出一条公共支出决议；任何成员都可提出。 */
  async proposeDecision(studioId: string, proposer: string, title: string, amount: number, recipient: string, requestId: string): Promise<DecisionRow> {
    await this.requireMemberInSource(studioId, proposer)
    if (!Number.isSafeInteger(amount) || amount < 0) throw refuse('GAME_INVALID_INPUT', 'amount must be a non-negative integer')
    if (recipient.trim() === '') throw refuse('GAME_INVALID_INPUT', 'a decision needs a recipient')
    const result = await this.writer.run({ businessKey: requestId, kind: 'decision-propose', parts: [studioId, proposer, title, String(amount), recipient], scope: `person:${proposer}` }, async manager => {
      const row: StudioDecisionEntity = {
        id: this.newId('decision'), studio_id: studioId, title, proposer, amount, recipient,
        status: 'proposed', approver: '', create_time: this.now(), update_time: this.now(),
      }
      await manager.getRepository(StudioDecisionSchema).save(row)
      return toDecision(row)
    })
    return result.value
  }

  /** Approve and execute one decision atomically; only the owner may approve. 原子地批准并执行决议；只有所有者可批准。 */
  async approveDecision(studioId: string, approver: string, decisionId: string): Promise<DecisionRow> {
    await this.requireRole(studioId, approver, ['owner'])
    const result = await this.writer.run({ businessKey: '', kind: 'decision-approve', parts: [studioId, decisionId], scope: `person:${approver}` }, async manager => {
      const repo = manager.getRepository(StudioDecisionSchema)
      const row = await repo.findOneBy({ id: decisionId, studio_id: studioId })
      if (row === undefined) throw refuse('GAME_NOT_FOUND', `no decision ${decisionId}`, { decisionId })
      if (row.status !== 'proposed') throw refuse('GAME_CONFLICT', `decision ${decisionId} is ${row.status}`, { decisionId })
      if (Number(row.amount) > 0) {
        await this.writer.payWithin(manager, studioAccount(studioId), row.recipient, Number(row.amount), `decision:${decisionId}:pay`, decisionId)
      }
      const next = { ...row, status: 'executed', approver, update_time: this.now() }
      await repo.save(next)
      return toDecision(next)
    })
    return result.value
  }

  /** Reject one decision; only the owner may reject. 拒绝一条决议；只有所有者可拒绝。 */
  async rejectDecision(studioId: string, approver: string, decisionId: string): Promise<DecisionRow> {
    await this.requireRole(studioId, approver, ['owner'])
    const repo = this.source.manager.getRepository(StudioDecisionSchema)
    const row = await repo.findOneBy({ id: decisionId, studio_id: studioId })
    if (row === undefined) throw refuse('GAME_NOT_FOUND', `no decision ${decisionId}`, { decisionId })
    if (row.status !== 'proposed') throw refuse('GAME_CONFLICT', `decision ${decisionId} is ${row.status}`, { decisionId })
    const next = { ...row, status: 'rejected', approver, update_time: this.now() }
    await repo.save(next)
    return toDecision(next)
  }

  /** List one studio's decisions. 列一个工作室的决议。 */
  async listDecisions(studioId: string): Promise<readonly DecisionRow[]> {
    const rows = await this.source.manager.getRepository(StudioDecisionSchema).findBy({ studio_id: studioId })
    return rows.map(toDecision).sort((left, right) => right.id.localeCompare(left.id))
  }

  /** Create one draft contract after checking parties, membership and splits. 校验收各方、成员与分成后创建草稿合同。 */
  async createContract(input: ContractInput, requestId: string): Promise<ContractRow> {
    return await this.contracts.create(input, requestId)
  }

  /** Fund one draft contract from the organizer into escrow, atomically. 组织者把草稿合同资金原子地转入托管。 */
  async fundContract(contractId: string, actor: string, requestId: string): Promise<ContractRow> {
    return await this.contracts.fund(contractId, actor, requestId)
  }

  /** Mark one funded contract accepted by its named worker. 由指定执行者接取已注资合同。 */
  async acceptContract(contractId: string, worker: string): Promise<ContractRow> {
    return await this.contracts.accept(contractId, worker)
  }

  /** Settle one accepted contract atomically: splits, refund or remainder and status together. 原子结算一份已接受合同：分成、退款或余款与状态一起完成。 */
  async settleContract(contractId: string, reviewer: string, success: boolean, requestId: string): Promise<ContractRow> {
    return await this.contracts.settle(contractId, reviewer, success, requestId)
  }

  /**
   * Close one accepted contract inside the caller's transaction: escrow splits or refund
   * and the terminal status commit together, so a settlement ledger row is atomic with it.
   * 在调用方事务内关闭一份已接受合同：托管分成或退款与终局状态一起提交，结算账本行因此与之原子。
   * @param manager - the caller's transaction; @param contractId - the contract;
   * @param reviewer - the named reviewer; @param success - whether the work passed.
   */
  async settleContractWithin(manager: Parameters<Parameters<AtomicWriter['run']>[1]>[0], contractId: string, reviewer: string, success: boolean): Promise<void> {
    await this.contracts.settleWithin(manager, contractId, reviewer, success)
  }

  /**
   * Cancel one funded or accepted contract before delivery: escrow returns to the
   * organizer, status becomes `cancelled` and a fact is appended; a delivered contract
   * refuses. 在交付前取消已注资或已接受合同：托管退回组织者、状态变 cancelled 并追加事实；已交付合同拒绝。
   * @param contractId - the contract; @param organizer - its organizer; @param reason - why;
   * @param goalId - the goal the cancellation came from.
   */
  async cancelContract(contractId: string, organizer: string, reason: string, goalId = ''): Promise<ContractRow> {
    return await this.contracts.cancel(contractId, organizer, reason, goalId)
  }

  /** Read one contract. 读一份合同。 */
  async contract(contractId: string): Promise<ContractRow | undefined> {
    return await this.contracts.get(contractId)
  }

  /** List one studio's contracts. 列一个工作室的合同。 */
  async listContracts(studioId: string): Promise<readonly ContractRow[]> {
    return await this.contracts.list(studioId)
  }

  /** Require the actor to be a member of the studio. 要求操作者是工作室成员。 */
  private async requireMemberInSource(studioId: string, personId: string): Promise<void> {
    const member = await this.source.manager.getRepository(StudioMemberSchema).findOneBy({ studio_id: studioId, person_id: personId })
    if (member === undefined) throw refuse('GAME_FORBIDDEN', `${personId} is not a member of ${studioId}`, { studioId, personId })
  }

  /** Require a named party to be a member and a real person still in service. 要求被点名的参与方是成员且是仍在岗的真实人物。 */
  private async requireParticipantInSource(studioId: string, personId: string): Promise<void> {
    await this.requireMemberInSource(studioId, personId)
    await this.requireInService(personId)
  }

  /**
   * Require the person to exist on the host and not have departed. The identity read
   * refuses both cases with its own structured code; without a host reader only the
   * tables can be checked, so this is a no-op for table-level books.
   * 要求此人存在于宿主且未离职。身份读取会用自身的结构化错误码拒绝这两种情况；没有宿主读取器时只能校验表内事实，
   * 因此对纯表级簿本检查为空操作。
   */
  private async requireInService(personId: string): Promise<void> {
    if (this.identities === undefined) return
    await this.identities.read(personId)
  }

  /** Require the actor to hold one of the given roles. 要求操作者持有给定角色之一。 */
  private async requireRole(studioId: string, personId: string, roles: readonly string[]): Promise<void> {
    const member = await this.source.manager.getRepository(StudioMemberSchema).findOneBy({ studio_id: studioId, person_id: personId })
    if (member === undefined || !roles.includes(member.role)) {
      throw refuse('GAME_FORBIDDEN', `${personId} does not hold ${roles.join('/')}`, { studioId, personId })
    }
  }
}
