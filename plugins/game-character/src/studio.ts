/**
 * Studios and contracts: shared work with escrowed money and splits agreed
 * before the work starts.
 *
 * A contract locks the organizer's VC in an escrow account named after the
 * contract, names a worker and an independent reviewer, and pays the agreed
 * basis points only after the reviewer settles it. A failed contract refunds the
 * organizer in full; no party can move the escrow directly.
 *
 * 工作室与合同：共享工作、托管资金、开工前约定的分成。
 *
 * 合同把组织者的 VC 锁进以合同命名的托管账户，指定执行者与独立验收者，只有验收者结算后才按约定基点支付；
 * 失败全额退回组织者；任何一方都不能直接动托管账户。
 *
 * @module @veren/game-character/studio
 */

import { randomUUID } from 'node:crypto'
import type { DataSource } from '@veren/orm'
import {
  ContractSchema, InventorySchema, StudioAssetSchema, StudioDecisionSchema, StudioMemberSchema, StudioSchema,
  type ContractEntity, type StudioDecisionEntity, type StudioEntity,
} from './entities.ts'
import { KeyedLock } from './lock.ts'
import type { GameWallet } from './wallet.ts'

/** The largest split total, in basis points. 分成总和上限（基点）。 */
export const BPS_TOTAL = 10_000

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
  readonly status: 'draft' | 'funded' | 'accepted' | 'settled' | 'refunded'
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

/** The studio book over one data source and wallet. 建在一个数据源与钱包上的工作室簿。 */
export class StudioBook {
  private readonly locks = new KeyedLock()

  /**
   * @param source - the data source carrying the studio and contract tables.
   * @param wallet - the wallet used for escrow and payouts.
   * @param now - the clock, injectable for tests.
   * @param newId - the id factory, injectable for tests.
   */
  constructor(
    readonly source: DataSource,
    readonly wallet: GameWallet,
    readonly now: () => number = Date.now,
    readonly newId: (prefix: string) => string = prefix => `${prefix}_${randomUUID()}`,
  ) {}

  /** Create one studio with its owner as the first member. 创建一个工作室，所有者即首位成员。 */
  async createStudio(owner: string, name: string): Promise<{ readonly studio: StudioEntity; readonly members: readonly string[] }> {
    if (owner.trim() === '') throw new Error('a studio needs an owner')
    const studio: StudioEntity = { id: this.newId('studio'), name, owner_person: owner, create_time: this.now() }
    await this.source.manager.getRepository(StudioSchema).save(studio)
    await this.source.manager.getRepository(StudioMemberSchema).save({ studio_id: studio.id, person_id: owner, role: 'owner' })
    return { studio, members: [owner] }
  }

  /** Add one member; only the studio owner may do it. 添加成员；只有工作室所有者可以。 */
  async addMember(studioId: string, actor: string, personId: string, role: string): Promise<void> {
    await this.requireRole(studioId, actor, ['owner'])
    if (personId.trim() === '') throw new Error('a member needs a person id')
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

  /** Read the public wallet balance of one studio. 读一个工作室的公共钱包余额。 */
  async studioWallet(studioId: string): Promise<number> {
    return (await this.wallet.balanceOf(studioAccount(studioId))).available
  }

  /** Contribute VC into the studio's public wallet, idempotently per request. 向工作室公共钱包出资，按请求幂等。 */
  async contribute(studioId: string, personId: string, amount: number, requestId: string): Promise<number> {
    await this.requireMember(studioId, personId)
    await this.wallet.payOnce(personId, studioAccount(studioId), amount, `studio:${studioId}:${requestId}`, studioId)
    return await this.studioWallet(studioId)
  }

  /** Contribute materials from a member's inventory into the studio's shared stock. 把成员库存里的材料贡献到工作室共享库存。 */
  async contributeStock(studioId: string, personId: string, itemKey: string, quantity: number): Promise<number> {
    if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new Error('quantity must be a positive integer')
    await this.requireMember(studioId, personId)
    const inventory = this.source.manager.getRepository(InventorySchema)
    const personal = await inventory.findOneBy({ person_id: personId, item_key: itemKey })
    const held = personal === undefined ? 0 : Number(personal.amount)
    if (held < quantity) throw new Error(`not enough ${itemKey} in personal stock`)
    await inventory.save({ person_id: personId, item_key: itemKey, amount: held - quantity })
    const stockRepo = this.source.manager.getRepository(StudioAssetSchema)
    const stock = await stockRepo.findOneBy({ studio_id: studioId, item_key: itemKey })
    const total = (stock === undefined ? 0 : Number(stock.amount)) + quantity
    await stockRepo.save({ studio_id: studioId, item_key: itemKey, amount: total })
    return total
  }

  /** Read the studio's shared stock. 读工作室共享库存。 */
  async studioStock(studioId: string): Promise<Readonly<Record<string, number>>> {
    const rows = await this.source.manager.getRepository(StudioAssetSchema).findBy({ studio_id: studioId })
    return Object.fromEntries(rows.map(row => [row.item_key, Number(row.amount)]))
  }

  /** Propose one public-spending decision; any member may propose. 提出一条公共支出决议；任何成员都可提出。 */
  async proposeDecision(studioId: string, proposer: string, title: string, amount: number, recipient: string): Promise<DecisionRow> {
    await this.requireMember(studioId, proposer)
    if (!Number.isSafeInteger(amount) || amount < 0) throw new Error('amount must be a non-negative integer')
    if (recipient.trim() === '') throw new Error('a decision needs a recipient')
    const row: StudioDecisionEntity = {
      id: this.newId('decision'), studio_id: studioId, title, proposer, amount, recipient,
      status: 'proposed', approver: '', create_time: this.now(), update_time: this.now(),
    }
    await this.source.manager.getRepository(StudioDecisionSchema).save(row)
    return toDecision(row)
  }

  /** Approve and execute one decision; only the owner may approve. 批准并执行一条决议；只有所有者可批准。 */
  async approveDecision(studioId: string, approver: string, decisionId: string): Promise<DecisionRow> {
    return await this.locks.run(`decision:${decisionId}`, async () => await this.approveLocked(studioId, approver, decisionId))
  }

  /** The approval sequence, which only runs while this decision is locked. 仅在决议被锁定时执行的批准序列。 */
  private async approveLocked(studioId: string, approver: string, decisionId: string): Promise<DecisionRow> {
    const row = await this.requiredDecision(studioId, decisionId)
    if (row.status !== 'proposed') throw new Error(`decision ${decisionId} is ${row.status}`)
    await this.requireRole(studioId, approver, ['owner'])
    if (Number(row.amount) > 0) {
      await this.wallet.payOnce(studioAccount(studioId), row.recipient, Number(row.amount), `decision:${decisionId}:pay`, decisionId)
    }
    return await this.updateDecision(row, 'executed', approver)
  }

  /** Reject one decision; only the owner may reject. 拒绝一条决议；只有所有者可拒绝。 */
  async rejectDecision(studioId: string, approver: string, decisionId: string): Promise<DecisionRow> {
    const row = await this.requiredDecision(studioId, decisionId)
    if (row.status !== 'proposed') throw new Error(`decision ${decisionId} is ${row.status}`)
    await this.requireRole(studioId, approver, ['owner'])
    return await this.updateDecision(row, 'rejected', approver)
  }

  /** List one studio's decisions. 列一个工作室的决议。 */
  async listDecisions(studioId: string): Promise<readonly DecisionRow[]> {
    const rows = await this.source.manager.getRepository(StudioDecisionSchema).findBy({ studio_id: studioId })
    return rows.map(toDecision).sort((left, right) => right.id.localeCompare(left.id))
  }

  /** Read one decision row inside its studio. 读工作室里的一条决议行。 */
  private async requiredDecision(studioId: string, decisionId: string): Promise<StudioDecisionEntity> {
    const row = await this.source.manager.getRepository(StudioDecisionSchema).findOneBy({ id: decisionId, studio_id: studioId })
    if (row === undefined) throw new Error(`no decision ${decisionId}`)
    return row
  }

  /** Persist one decision status. 保存一条决议状态。 */
  private async updateDecision(row: StudioDecisionEntity, status: 'executed' | 'rejected', approver: string): Promise<DecisionRow> {
    const next = { ...row, status, approver, update_time: this.now() }
    await this.source.manager.getRepository(StudioDecisionSchema).save(next)
    return toDecision(next)
  }

  /** Create one draft contract after checking parties and splits. 校验各方与分成后创建草稿合同。 */
  async createContract(input: ContractInput): Promise<ContractRow> {
    if (input.worker === input.reviewer || input.organizer === input.worker || input.organizer === input.reviewer) {
      throw new Error('organizer, worker and reviewer must be different people')
    }
    if (!Number.isSafeInteger(input.totalVc) || input.totalVc <= 0) throw new Error('a contract needs a positive total')
    if (input.workerBps < 0 || input.reviewerBps < 0 || input.workerBps + input.reviewerBps > BPS_TOTAL) {
      throw new Error('splits must be non-negative basis points and add up to at most 10000')
    }
    await this.requireMember(input.studioId, input.organizer)
    const row: ContractEntity = {
      id: this.newId('contract'), studio_id: input.studioId, title: input.title,
      organizer: input.organizer, worker: input.worker, reviewer: input.reviewer,
      total_vc: input.totalVc, worker_bps: input.workerBps, reviewer_bps: input.reviewerBps,
      status: 'draft', create_time: this.now(), update_time: this.now(),
    }
    await this.source.manager.getRepository(ContractSchema).save(row)
    return toContract(row)
  }

  /** Fund one draft contract from the organizer into escrow. 组织者把草稿合同资金转入托管。 */
  async fundContract(contractId: string, actor: string, requestId: string): Promise<ContractRow> {
    const row = await this.requireContract(contractId)
    if (row.organizer !== actor) throw new Error('only the organizer funds the contract')
    if (row.status !== 'draft') throw new Error(`contract ${contractId} is ${row.status}`)
    await this.wallet.payOnce(actor, escrowAccount(contractId), Number(row.total_vc), `contract:${contractId}:fund:${requestId}`, contractId)
    return await this.update(row, 'funded')
  }

  /** Mark one funded contract accepted by its named worker. 由指定执行者接取已注资合同。 */
  async acceptContract(contractId: string, worker: string): Promise<ContractRow> {
    const row = await this.requireContract(contractId)
    if (row.worker !== worker) throw new Error('only the named worker accepts the contract')
    if (row.status !== 'funded') throw new Error(`contract ${contractId} is ${row.status}`)
    return await this.update(row, 'accepted')
  }

  /** Settle one accepted contract after the named reviewer agrees or refuses. 由指定验收者同意或拒绝后结算。 */
  async settleContract(contractId: string, reviewer: string, success: boolean, requestId: string): Promise<ContractRow> {
    return await this.locks.run(`contract:${contractId}`, async () => await this.settleLocked(contractId, reviewer, success, requestId))
  }

  /** The settlement sequence, which only runs while this contract is locked. 仅在合同被锁定时执行的结算序列。 */
  private async settleLocked(contractId: string, reviewer: string, success: boolean, requestId: string): Promise<ContractRow> {
    const row = await this.requireContract(contractId)
    if (row.reviewer !== reviewer) throw new Error('only the named reviewer settles the contract')
    if (row.status !== 'accepted') throw new Error(`contract ${contractId} is ${row.status}`)
    if (!success) {
      await this.wallet.payOnce(escrowAccount(contractId), row.organizer, Number(row.total_vc), `contract:${contractId}:refund:${requestId}`, contractId)
      return await this.update(row, 'refunded')
    }
    await this.payout(row, requestId)
    return await this.update(row, 'settled')
  }

  /** Read one contract. 读一份合同。 */
  async contract(contractId: string): Promise<ContractRow | undefined> {
    const row = await this.source.manager.getRepository(ContractSchema).findOneBy({ id: contractId })
    return row === undefined ? undefined : toContract(row)
  }

  /** List one studio's contracts. 列一个工作室的合同。 */
  async listContracts(studioId: string): Promise<readonly ContractRow[]> {
    const rows = await this.source.manager.getRepository(ContractSchema).findBy({ studio_id: studioId })
    return rows.map(toContract).sort((left, right) => left.id.localeCompare(right.id))
  }

  /** Pay the agreed splits out of escrow and return the remainder to the organizer. 从托管支付约定分成，余额退回组织者。 */
  private async payout(row: ContractEntity, requestId: string): Promise<void> {
    const total = Number(row.total_vc)
    const worker = Math.floor(total * Number(row.worker_bps) / BPS_TOTAL)
    const reviewer = Math.floor(total * Number(row.reviewer_bps) / BPS_TOTAL)
    const organizer = total - worker - reviewer
    const escrow = escrowAccount(row.id)
    const key = (part: string): string => `contract:${row.id}:${part}:${requestId}`
    if (worker > 0) await this.wallet.payOnce(escrow, row.worker, worker, key('worker'), row.id)
    if (reviewer > 0) await this.wallet.payOnce(escrow, row.reviewer, reviewer, key('reviewer'), row.id)
    if (organizer > 0) await this.wallet.payOnce(escrow, row.organizer, organizer, key('organizer'), row.id)
  }

  /** Persist the next status. 保存下一个状态。 */
  private async update(row: ContractEntity, status: ContractEntity['status']): Promise<ContractRow> {
    const next = { ...row, status, update_time: this.now() }
    await this.source.manager.getRepository(ContractSchema).save(next)
    return toContract(next)
  }

  /** Require one row. 要求一份合同存在。 */
  private async requireContract(contractId: string): Promise<ContractEntity> {
    const row = await this.source.manager.getRepository(ContractSchema).findOneBy({ id: contractId })
    if (row === undefined) throw new Error(`no contract ${contractId}`)
    return row
  }

  /** Require the actor to be a member of the studio. 要求操作者是工作室成员。 */
  private async requireMember(studioId: string, personId: string): Promise<void> {
    const member = await this.source.manager.getRepository(StudioMemberSchema).findOneBy({ studio_id: studioId, person_id: personId })
    if (member === undefined) throw new Error(`${personId} is not a member of ${studioId}`)
  }

  /** Require the actor to hold one of the given roles. 要求操作者持有给定角色之一。 */
  private async requireRole(studioId: string, personId: string, roles: readonly string[]): Promise<void> {
    const member = await this.source.manager.getRepository(StudioMemberSchema).findOneBy({ studio_id: studioId, person_id: personId })
    if (member === undefined || !roles.includes(member.role)) throw new Error(`${personId} does not hold ${roles.join('/')}`)
  }
}

/** The escrow account of one contract. 一份合同的托管账户。 */
export function escrowAccount(contractId: string): string {
  return `contract:${contractId}`
}

/** The public wallet account of one studio. 一个工作室的公共钱包账户。 */
export function studioAccount(studioId: string): string {
  return `studio:${studioId}`
}

/** Map one contract row onto the public shape. 把合同行映射为公开形状。 */
function toContract(row: ContractEntity): ContractRow {
  return {
    id: row.id, studioId: row.studio_id, title: row.title, organizer: row.organizer, worker: row.worker,
    reviewer: row.reviewer, totalVc: Number(row.total_vc), workerBps: Number(row.worker_bps),
    reviewerBps: Number(row.reviewer_bps), status: row.status as ContractRow['status'],
  }
}

/** Map one decision row onto the public shape. 把决议行映射为公开形状。 */
function toDecision(row: StudioDecisionEntity): DecisionRow {
  return {
    id: row.id, studioId: row.studio_id, title: row.title, proposer: row.proposer,
    amount: Number(row.amount), recipient: row.recipient,
    status: row.status as DecisionRow['status'], approver: row.approver,
  }
}
