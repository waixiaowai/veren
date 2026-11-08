/**
 * The run settlement surface the kernel outbox replays against: one delivery row
 * carries the run, the goal, the acceptance outcome and the quest or contract the
 * run belonged to. The character side decides who is paid, once, inside one
 * transaction that also folds in energy, proficiency, credit facts and the work
 * record — so a completed run can never lose its reward, and a replay can never
 * pay twice.
 *
 * 内核 outbox 向角色侧重放时所调用的结算面：一行投递携带运行、目标、验收结果与该运行所属的委托或合同。
 * 角色侧在一笔事务里决定付给谁、只付一次，并同时写入精力、熟练度、信用事实与作品记录——运行完成后不会丢失奖励，
 * 重放也不会付两次。
 *
 * @module @veren/game-character/settlement
 */

import type { WorkOffer } from '@veren/game-domain'
import { fingerprintOf } from '@veren/game-domain'
import { CancellationSchema, ContractSchema, CreditEventSchema, ProficiencySchema, ProjectSchema, QuestSchema, QuestStateSchema, SettlementSchema, WorkSchema, type SettlementEntity } from './entities.ts'
import type { EntityManager } from '@veren/orm'
import { STARTER_CATALOG } from './content.ts'
import { refuse } from './errors.ts'

/** The settlement rule version stamped on every ledger row. 每条结算账本行写明的结算规则版本。 */
export const SETTLE_RULE_VERSION = 'settle-rules:2'

/** One delivery row the kernel enqueues when a run completes. 内核在运行完成时入队的投递行。 */
export interface SettlementInput {
  readonly runId: string
  readonly goalId: string
  /** The identity the goal was created by; the only identity that may be paid. 目标创建者；唯一可被支付的标识。 */
  readonly worker: string
  readonly questId: string
  readonly contractId: string
  readonly projectId: string
  /** The contract reviewer the caller claims; checked against the contract row. 调用方声称的合同验收人；会与合同行核对。 */
  readonly reviewer: string
  readonly passed: boolean
  readonly workspace: string
  readonly evidence: readonly string[]
}

/** What one settlement did. 一次结算做了什么。 */
export interface SettlementResult {
  readonly worker: string
  readonly kind: 'quest' | 'contract' | 'project' | 'work'
  readonly success: boolean
  readonly rewardVc: number
  readonly proficiencyGain: number
  readonly energySpent: number
  readonly creditRefused?: string
}

/** Read a delivery payload back into the settlement input. 把投递载荷读回结算输入。 */
export function settlementOf(payload: Readonly<Record<string, string>>): SettlementInput {
  return {
    runId: payload['runId'] ?? '', goalId: payload['goalId'] ?? '', worker: payload['worker'] ?? '',
    questId: payload['questId'] ?? '', contractId: payload['contractId'] ?? '', projectId: payload['projectId'] ?? '',
    reviewer: payload['reviewer'] ?? '', passed: payload['passed'] === 'true',
    workspace: payload['workspace'] ?? '', evidence: (payload['evidence'] ?? '').split('\n').filter(line => line !== ''),
  }
}

/** The business one settlement closes. 一次结算关闭的业务。 */
export interface SettlementBusiness {
  readonly kind: SettlementResult['kind']
  /** The business row id; a run that closes no business is keyed by its own run id. 业务行 id；不关闭业务的运行以自身运行 id 为键。 */
  readonly businessId: string
  /** The ledger business key: kind plus business id, never the run id. 账本业务键：业务类型加业务 id，绝不再用运行 id。 */
  readonly key: string
}

/** Which business one settlement closed, and its stable business id. 一次结算关闭了哪种业务及其稳定业务 id。 */
export function businessOf(input: SettlementInput): SettlementBusiness {
  const kind = input.questId !== '' ? 'quest'
    : input.contractId !== '' ? 'contract'
      : input.projectId !== '' ? 'project' : 'work'
  /**
   * A world quest is repeatable content: each character that takes it may finish it
   * once, so the quest's business id carries the worker. A contract and a project are
   * already unique rows, and a run without business is keyed by itself.
   * 世界委托是可重复内容：每个接取它的角色都能完成一次，因此委托的业务 id 带上执行者。合同与项目本身即唯一行，
   * 没有业务的运行按自身做键。
   */
  const businessId = input.questId !== '' ? `${input.questId}@${input.worker}`
    : input.contractId !== '' ? input.contractId
      : input.projectId !== '' ? input.projectId : input.runId
  return { kind, businessId, key: `settle:${kind}:${businessId}` }
}

/** Hash the sorted evidence lines, so the same evidence always yields the same hash. 哈希排序后的证据行，同一证据恒得同一哈希。 */
export function evidenceHashOf(evidence: readonly string[]): string {
  return fingerprintOf([...evidence].sort())
}

/** The full settlement fingerprint: every fact that makes this settlement unique. 完整结算指纹：使本次结算唯一的所有事实。 */
export function settlementFingerprint(input: SettlementInput, business: SettlementBusiness, evidenceHash: string): string {
  return fingerprintOf([
    input.runId, input.goalId, input.worker, business.kind, business.businessId,
    input.passed ? '1' : '0', evidenceHash, SETTLE_RULE_VERSION,
  ])
}

/** Read one settlement ledger row by its business key. 按业务键读一行结算账本。 */
export async function ledgerOf(manager: EntityManager, kind: string, businessId: string): Promise<SettlementEntity | undefined> {
  return await manager.getRepository(SettlementSchema).findOneBy({ kind, business_id: businessId })
}

/** Whether one business already has a settlement fact, which makes it undeliverable to cancel. 某个业务是否已有结算事实；有则不可取消。 */
export async function settledBusinessWithin(manager: EntityManager, kind: string, businessId: string): Promise<boolean> {
  return (await ledgerOf(manager, kind, businessId)) !== undefined
}

/** One cancellation fact the character side appends when a player aborts work. 玩家中止工作时角色侧追加的一行取消事实。 */
export interface CancellationFact {
  readonly kind: 'quest' | 'contract' | 'project' | 'goal'
  /** The business id the abort released; a quest carries its worker. 中止释放的业务 id；委托带上执行者。 */
  readonly businessId: string
  readonly actor: string
  readonly reason: string
  /** The goal the abort came from, empty for a direct business command. 中止来自的目标；直接业务命令为空。 */
  readonly goalId: string
}

/**
 * Append one cancellation fact inside the caller's transaction. The id is derived from
 * the fact and the clock, so the caller's journal, not this id, decides idempotency.
 * 在调用方事务内追加一行取消事实。id 由事实与时钟推导，因此幂等由调用方日志而非此 id 决定。
 * @param manager - the transaction that also released the business.
 * @param fact - what was cancelled, by whom and why.
 */
export async function recordCancellationWithin(manager: EntityManager, fact: CancellationFact): Promise<void> {
  const now = Date.now()
  const id = `cancel_${fingerprintOf([fact.kind, fact.businessId, fact.actor, String(now)])}`
  await manager.getRepository(CancellationSchema).save({
    id, kind: fact.kind, business_id: fact.businessId, actor: fact.actor,
    reason: fact.reason, goal_id: fact.goalId, create_time: now,
  })
}

/** Refuse when the same business already settled a different request. 同一业务已结算过不同请求时拒绝。 */
export async function assertNoSettlementConflict(
  manager: EntityManager, business: SettlementBusiness, fingerprint: string,
): Promise<void> {
  const existing = await ledgerOf(manager, business.kind, business.businessId)
  if (existing !== undefined && existing.fingerprint !== fingerprint) {
    throw refuse('GAME_SETTLE_CONFLICT', `business ${business.key} already settled with a different request`, {
      businessKey: business.key, expected: existing.fingerprint, received: fingerprint,
    })
  }
}

/** Write one settlement ledger row; a second writer of the same business is refused. 写一行结算账本；同一业务的第二个写入者被拒绝。 */
export async function recordSettlementWithin(
  manager: EntityManager, input: SettlementInput, business: SettlementBusiness, fingerprint: string, evidenceHash: string,
): Promise<void> {
  await assertNoSettlementConflict(manager, business, fingerprint)
  const now = Date.now()
  const row: SettlementEntity = {
    id: `settle_${fingerprint}`, kind: business.kind, business_id: business.businessId,
    run_id: input.runId, goal_id: input.goalId, worker: input.worker, passed: input.passed ? 1 : 0,
    fingerprint, rule_version: SETTLE_RULE_VERSION, evidence_hash: evidenceHash, create_time: now, update_time: now,
  }
  try {
    await manager.getRepository(SettlementSchema).save(row)
  } catch (error) {
    if (error instanceof Error && /UNIQUE constraint failed/iu.test(error.message)) {
      throw refuse('GAME_SETTLE_CONFLICT', `business ${business.key} was settled by another writer`, { businessKey: business.key })
    }
    throw error
  }
}

/** Read one quest template or refuse. 读一个委托模板或拒绝。 */
function questTemplate(questId: string): (typeof STARTER_CATALOG.quests)[number] {
  const quest = STARTER_CATALOG.quests.find(item => item.id === questId)
  if (quest === undefined) throw refuse('GAME_NOT_FOUND', `no quest ${questId}`, { questId })
  return quest
}

/** Build the fixed work offer a quest hands to the character rules. 由委托构造交给角色规则的固定工作。 */
export function offerFromQuest(questId: string): WorkOffer {
  const quest = questTemplate(questId)
  return {
    id: `quest:${quest.id}`, profession: quest.profession as WorkOffer['profession'],
    difficulty: quest.difficulty, energyCost: quest.energyCost, minCredit: quest.minCredit, rewardVc: quest.rewardVc,
  }
}

/** Read the quest's acceptance items from the persisted template. 从持久模板读取委托验收项。 */
export function acceptanceOfQuest(questId: string): readonly string[] {
  return questTemplate(questId).acceptance
}

/** Record one credit fact row for one profession. 为某职业记录一条信用事实。 */
export async function creditFact(
  manager: EntityManager, personId: string, profession: string, event: string, delta: number, reference: string,
): Promise<void> {
  await manager.getRepository(CreditEventSchema).save({
    id: `credit_${fingerprintOf([personId, reference, event, String(delta)])}`,
    person_id: personId, profession, event, delta, reference, create_time: Date.now(),
  })
}

/** Persist the work record once per goal. 每个目标只保存一次作品记录。 */
export async function recordWorkOnce(
  manager: EntityManager, owner: string, goalId: string, title: string, workspace: string, evidence: readonly string[],
): Promise<void> {
  const repo = manager.getRepository(WorkSchema)
  if ((await repo.findOneBy({ goal_id: goalId })) !== undefined) return
  await repo.save({ id: `work_${goalId}`, owner, goal_id: goalId, title, workspace, evidence_json: evidence, create_time: Date.now() })
}

/** Load the character's proficiency map. 读取角色熟练度映射。 */
export async function proficiencyOf(manager: EntityManager, personId: string): Promise<Record<string, number>> {
  const rows = await manager.getRepository(ProficiencySchema).findBy({ person_id: personId })
  return Object.fromEntries(rows.map(row => [row.profession, Number(row.value)]))
}

/** Read the persisted quest template now, so a settlement never trusts the caller. 现在读取持久委托模板，结算不信任调用方。 */
export async function questRow(manager: EntityManager, questId: string) {
  const row = await manager.getRepository(QuestSchema).findOneBy({ id: questId })
  if (row === undefined) throw refuse('GAME_NOT_FOUND', `no quest ${questId}`, { questId })
  return row
}

/** Read one quest state row for one character. 读一个角色对一份委托的状态行。 */
export async function questState(manager: EntityManager, personId: string, questId: string) {
  return await manager.getRepository(QuestStateSchema).findOneBy({ person_id: personId, quest_id: questId })
}

/** Read one contract row or refuse. 读一行合同或拒绝。 */
export async function contractRow(manager: EntityManager, contractId: string) {
  const row = await manager.getRepository(ContractSchema).findOneBy({ id: contractId })
  if (row === undefined) throw refuse('GAME_NOT_FOUND', `no contract ${contractId}`, { contractId })
  return row
}

/** Read one project row or refuse. 读一行项目或拒绝。 */
export async function projectRow(manager: EntityManager, projectId: string) {
  const row = await manager.getRepository(ProjectSchema).findOneBy({ id: projectId })
  if (row === undefined) throw refuse('GAME_NOT_FOUND', `no project ${projectId}`, { projectId })
  return row
}
