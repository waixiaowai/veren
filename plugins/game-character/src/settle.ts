/**
 * The settlement surface the runner replays against: one verified run folds energy,
 * proficiency, credit facts, the work record and the quest/contract/project state
 * change into one character transaction, and pays the fixed reward only inside it.
 *
 * A settlement is keyed by the business it closes — never by its run id — and a
 * settlement ledger row with a unique (kind, business_id) makes a second claim on
 * the same quest, contract or project impossible regardless of how many runs point
 * at it. A failed run records a failed settlement too: it pays nothing and raises
 * no proficiency, and a restart replays exactly the same refusal.
 *
 * 运行器重放的结算面：一次已验收的运行把精力、熟练度、信用事实、作品记录与委托/合同/项目状态变更折进同一笔
 * 角色事务，并只在其中支付固定奖励。
 *
 * 结算按它关闭的业务做键——绝不再按运行 id——账本行以 (kind, business_id) 唯一，使同一委托、合同或项目无论
 * 有多少运行指向它都无法被第二次领取。失败的运行同样写入一条失败结算事实：不付款、不提升熟练度，重启重放得到
 * 与首次完全相同的拒绝。
 *
 * @module @veren/game-character/settle
 */

import { resolveWork, type CharacterState } from '@veren/game-domain'
import type { EntityManager } from '@veren/orm'
import { cancelProjectWithin, cancelQuestWithin, isCancellationSkip } from './account-surface.ts'
import { ProjectSchema, QuestStateSchema } from './entities.ts'
import { refuse } from './errors.ts'
import { saveStateWithin, workStateWithin } from './state-actions.ts'
import {
  assertNoSettlementConflict, businessOf, contractRow, creditFact, evidenceHashOf, offerFromQuest, projectRow,
  questState, recordSettlementWithin, recordWorkOnce, settlementFingerprint, settlementOf,
  type SettlementBusiness, type SettlementInput, type SettlementResult,
} from './settlement.ts'
import { StudioBook } from './studio.ts'
import type { AtomicWriter } from './tx.ts'

/** What one settlement input says. 一次结算输入的内容。 */
export type SettleInput = SettlementInput

/** Apply one verified run to its worker, once. 把一次已验收的运行只应用一次到它的执行者。 */
export class SettlementBook {
  /** The studio book whose escrow moves a contract settlement reuses. 合同结算复用其托管资金动作的工作室簿。 */
  private readonly studios: StudioBook

  /**
   * @param writer - the atomic writer over the character database.
   * @param studios - the studio book to reuse for contract escrow, built over the same source when omitted.
   */
  constructor(private readonly writer: AtomicWriter, studios?: StudioBook) {
    this.studios = studios ?? new StudioBook(writer.source, writer.wallet)
  }

  /**
   * Settle one delivery row by its business key, replaying safely.
   * @param payload - the delivery payload the kernel enqueued.
   * @returns what this settlement did.
   */
  async settle(payload: Readonly<Record<string, string>>): Promise<SettlementResult> {
    const input = settlementOf(payload)
    if (input.runId === '') throw refuse('GAME_INVALID_INPUT', 'a settlement needs a run id')
    const business = businessOf(input)
    this.requireOneBusiness(input, business)
    const evidenceHash = evidenceHashOf(input.evidence)
    const fingerprint = settlementFingerprint(input, business, evidenceHash)
    await assertNoSettlementConflict(this.writer.source.manager, business, fingerprint)
    const result = await this.writer.run({ businessKey: business.key, kind: 'settle', parts: [fingerprint] }, async manager =>
      await this.applyWithin(manager, input, business, fingerprint, evidenceHash))
    return result.value
  }

  /** Require exactly one business id, and a goal for every real business. 要求恰好一个业务 id，且每种真实业务都指明目标。 */
  private requireOneBusiness(input: SettlementInput, business: SettlementBusiness): void {
    const named = [input.questId, input.contractId, input.projectId].filter(value => value !== '').length
    if (named > 1) throw refuse('GAME_INVALID_INPUT', 'a settlement closes one business, not several', { businessKey: business.key })
    if (business.kind !== 'work' && input.goalId === '') {
      throw refuse('GAME_INVALID_INPUT', 'a business settlement must name the goal that carried it', { businessKey: business.key })
    }
  }

  /**
   * Release the business a stopped goal had claimed, only when it has no delivery yet:
   * a taken quest returns to `open`, an open project records a cancellation fact, and a
   * funded/accepted contract is refunded only when the goal owner is its organizer.
   * A delivered business is left untouched, because a player stop deletes no real work.
   * 释放已停止目标认领的业务，且仅当尚无交付：已接委托回到 `open`，开放项目记录取消事实，已注资/已接受合同仅在
   * 目标属主就是组织者时退款。已交付业务原样保留，玩家停止不删除任何真实成果。
   * @param owner - the goal owner whose claim is released.
   * @param metadata - the goal metadata naming the business (questId/contractId/projectId).
   * @param reason - why the player stopped the goal.
   * @param goalId - the goal the release came from, recorded in the cancellation fact.
   * @returns the business keys this call really released.
   */
  async cancelBusinessForGoal(
    owner: string, metadata: Readonly<Record<string, string>>, reason: string, goalId = '',
  ): Promise<readonly string[]> {
    const released: string[] = []
    const questId = metadata['questId'] ?? ''
    if (questId !== '' && await this.quietly(async () => (await cancelQuestWithin(this.writer, owner, questId, reason, goalId)).cancelled)) {
      released.push(`quest:${questId}`)
    }
    const projectId = metadata['projectId'] ?? ''
    if (projectId !== '' && await this.quietly(async () => (await cancelProjectWithin(this.writer, owner, projectId, reason, goalId)).cancelled)) {
      released.push(`project:${projectId}`)
    }
    const contractId = metadata['contractId'] ?? ''
    if (contractId !== '' && await this.ownedContract(contractId, owner)
      && await this.quietly(async () => (await this.studios.cancelContract(contractId, owner, reason, goalId)).status === 'cancelled')) {
      released.push(`contract:${contractId}`)
    }
    return released
  }

  /** Run one release, treating "cannot release now" as a kept business rather than an error. 执行一次释放；把"当前不可释放"当作保留业务而非错误。 */
  private async quietly(action: () => Promise<boolean>): Promise<boolean> {
    try {
      return await action()
    } catch (error: unknown) {
      if (isCancellationSkip(error)) return false
      throw error
    }
  }

  /** Whether the goal owner is the organizer of the named contract. 目标属主是否就是被点名合同的组织者。 */
  private async ownedContract(contractId: string, owner: string): Promise<boolean> {
    const row = await this.studios.contract(contractId)
    return row !== undefined && row.organizer === owner
  }

  /** The work one settlement performs inside its transaction. 一次结算在其事务内执行的工作。 */
  private async applyWithin(
    manager: EntityManager, input: SettlementInput, business: SettlementBusiness, fingerprint: string, evidenceHash: string,
  ): Promise<SettlementResult> {
    await this.validateWithin(manager, input, business)
    const state = await workStateWithin(manager, input.worker, this.writer.identity)
    const offer = input.questId === '' ? defaultOffer(state) : offerFromQuest(input.questId)
    const outcome = resolveWork(state, offer, input.passed)
    await saveStateWithin(manager, outcome.state)
    await creditFact(manager, input.worker, state.profession, input.passed ? 'accepted' : 'late', input.passed ? 8 : -5, business.key)
    if (input.passed) {
      await recordWorkOnce(manager, input.worker, input.goalId, input.goalId, input.workspace, input.evidence)
      await this.payReward(manager, input, offer.rewardVc, business)
    }

    await this.closeBusiness(manager, input, business)
    await recordSettlementWithin(manager, input, business, fingerprint, evidenceHash)
    return {
      worker: input.worker, kind: business.kind, success: input.passed,
      rewardVc: input.passed ? offer.rewardVc : 0, proficiencyGain: outcome.proficiencyGain, energySpent: offer.energyCost,
    }
  }

  /** Re-check the real business relation before any money moves. 在任何资金移动前重新核对真实业务关系。 */
  private async validateWithin(manager: EntityManager, input: SettlementInput, business: SettlementBusiness): Promise<void> {
    if (business.kind === 'quest') return await this.requireQuestWithin(manager, input)
    if (business.kind === 'contract') return await this.requireContractWithin(manager, input)
    if (business.kind === 'project') return await this.requireProjectWithin(manager, input)
  }

  /** A quest must be taken by the paying worker and still be takeable. 委托必须由被付款的执行者接取且仍处于已接取状态。 */
  private async requireQuestWithin(manager: EntityManager, input: SettlementInput): Promise<void> {
    offerFromQuest(input.questId)
    const state = await questState(manager, input.worker, input.questId)
    if (state === undefined) throw refuse('GAME_NOT_FOUND', `no quest state for ${input.worker} on ${input.questId}`, { questId: input.questId })
    if (state.status !== 'taken') throw refuse('GAME_ALREADY_SETTLED', `quest ${input.questId} is ${state.status} for ${input.worker}`, { questId: input.questId })
  }

  /** A contract must be accepted by the exact worker, and the claimed reviewer must match. 合同必须由正是该执行者接受，且声称的验收人必须一致。 */
  private async requireContractWithin(manager: EntityManager, input: SettlementInput): Promise<void> {
    const row = await contractRow(manager, input.contractId)
    if (row.status !== 'accepted') throw refuse('GAME_ALREADY_SETTLED', `contract ${input.contractId} is ${row.status}`, { contractId: input.contractId })
    if (row.worker !== input.worker) throw refuse('GAME_NOT_OWNER', `contract ${input.contractId} belongs to ${row.worker}`, { contractId: input.contractId, actor: input.worker })
    if (input.reviewer !== '' && input.reviewer !== row.reviewer) {
      throw refuse('GAME_NOT_OWNER', `contract ${input.contractId} names reviewer ${row.reviewer}`, { contractId: input.contractId, actor: input.reviewer })
    }
  }

  /** A project must be open and owned by the paying worker. 项目必须开放且归被付款的执行者所有。 */
  private async requireProjectWithin(manager: EntityManager, input: SettlementInput): Promise<void> {
    const row = await projectRow(manager, input.projectId)
    if (row.status !== 'open') throw refuse('GAME_ALREADY_SETTLED', `project ${input.projectId} is ${row.status}`, { projectId: input.projectId })
    if (row.owner !== input.worker) throw refuse('GAME_NOT_OWNER', `project ${input.projectId} belongs to ${row.owner}`, { projectId: input.projectId, actor: input.worker })
  }

  /** Pay the fixed reward from the treasury, keyed by business rather than by run. 按业务键（而非运行 id）从金库支付固定奖励。 */
  private async payReward(manager: EntityManager, input: SettlementInput, rewardVc: number, business: SettlementBusiness): Promise<void> {
    if (rewardVc <= 0) return
    await this.writer.payWithin(manager, 'system:treasury', input.worker, rewardVc, `reward:${business.key}:${input.worker}`, business.businessId)
  }

  /** Close the quest, contract or project the run belonged to. 关闭该运行所属的委托、合同或项目。 */
  private async closeBusiness(manager: EntityManager, input: SettlementInput, business: SettlementBusiness): Promise<void> {
    if (business.kind === 'quest') return await this.closeQuestWithin(manager, input)
    if (business.kind === 'contract') return await this.closeContractWithin(manager, input)
    if (business.kind === 'project') return await this.closeProjectWithin(manager, input)
  }

  /** Move a taken quest to its terminal state with one conditional update. 用一次条件更新把已接取委托推进到终局。 */
  private async closeQuestWithin(manager: EntityManager, input: SettlementInput): Promise<void> {
    const update = await manager.update(QuestStateSchema, { person_id: input.worker, quest_id: input.questId, status: 'taken' }, {
      status: input.passed ? 'completed' : 'failed', update_time: Date.now(),
    })
    if (update.affected !== 1) throw refuse('GAME_ALREADY_SETTLED', `quest ${input.questId} was closed by another writer`, { questId: input.questId })
  }

  /** Close an accepted contract through the studio book's escrow. 通过工作室簿的托管分账关闭已接受合同。 */
  private async closeContractWithin(manager: EntityManager, input: SettlementInput): Promise<void> {
    const row = await contractRow(manager, input.contractId)
    await this.studios.settleContractWithin(manager, row.id, row.reviewer, input.passed)
  }

  /** Move an open project to its terminal state with one conditional update. 用一次条件更新把开放项目推进到终局。 */
  private async closeProjectWithin(manager: EntityManager, input: SettlementInput): Promise<void> {
    const update = await manager.update(ProjectSchema, { id: input.projectId, owner: input.worker, status: 'open' }, {
      status: input.passed ? 'completed' : 'failed', update_time: Date.now(),
    })
    if (update.affected !== 1) throw refuse('GAME_ALREADY_SETTLED', `project ${input.projectId} was closed by another writer`, { projectId: input.projectId })
  }
}

/** The fixed offer of a run that belongs to no quest: public difficulty and cost. 无委托运行的固定工作：公开难度与成本。 */
function defaultOffer(state: CharacterState) {
  return {
    id: `run:${state.personId}`, profession: state.profession, difficulty: 2,
    energyCost: 20, minCredit: 0, rewardVc: 0,
  }
}
