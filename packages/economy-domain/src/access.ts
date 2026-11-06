/**
 * The who-may-do-what rules the service layer must apply before it writes.
 *
 * Docs `permissions.md` names the principals and the conditions; this module
 * turns each row into one predicate. Keeping them pure means the service cannot
 * quietly grow a second permission rule, and a conflict-of-interest check is
 * testable without a database.
 *
 * 服务层写库前必须应用的「谁可以做什么」规则。
 *
 * 文档 `permissions.md` 点名了主体与条件；本模块把每一行变成一个谓词。保持纯函数意味着
 * 服务不可能悄悄长出第二套权限规则，利益冲突检查也不需要数据库即可测试。
 *
 * @module @veren/economy-domain/access
 */

import type { ControllerId, PersonId } from './ids.ts'
import { isQuestEditable, type QuestStatus } from './states.ts'

/** One actor: the person acting plus the controlling subject behind it. 一个执行者：行动的人及其背后的控制主体。 */
export interface Party {
  /** The person identity that owns the assets. 拥有资产的人身份。 */
  readonly personId: PersonId
  /** The controlling user or organization. 控制主体用户或组织。 */
  readonly controllerId: ControllerId
}

/** The facts a quest permission decision needs. 任务权限判定所需事实。 */
export interface QuestFacts {
  /** Who published and funded the task. 谁发布并出资。 */
  readonly publisherId: PersonId
  /** The publisher's controlling subject. 发布者的控制主体。 */
  readonly publisherController: ControllerId
  /** Who currently holds the lease, once claimed. 一旦接取，谁持有租约。 */
  readonly claimantId?: PersonId | undefined
  /** The claimant's controlling subject. 接取者的控制主体。 */
  readonly claimantController?: ControllerId | undefined
  /** The quest state. 任务状态。 */
  readonly status: QuestStatus
}

/** The facts a license decision needs. 授权判定所需事实。 */
export interface LicenseFacts {
  /** Whether the license is active. 授权是否有效。 */
  readonly status: 'active' | 'exhausted' | 'revoked'
  /** How the license is scoped. 授权范围方式。 */
  readonly mode: 'permanent' | 'uses' | 'duration'
  /** Remaining uses of a use-count license. 次数型授权的剩余次数。 */
  readonly remainingUses?: number | undefined
  /** Expiry instant of a duration license. 期限型授权的到期时刻。 */
  readonly expiresAt?: number | undefined
}

/** The facts a purchase approval decision needs. 购买批准判定所需事实。 */
export interface AllowanceFacts {
  /** The VC ceiling for one action. 单次动作的 VC 上限。 */
  readonly vcLimit: number
  /** The amount above which the user must approve. 超过该金额需用户批准。 */
  readonly requiresApprovalAbove: number
}

/**
 * Whether two parties share one controlling subject. Related trades are
 * recognised by controller, never by the surface person id, so creating a
 * second person cannot launder a self-deal.
 * @param left - one party.
 * @param right - another party.
 * @returns true when both belong to the same controller.
 */
export function sameController(left: Party, right: Party): boolean {
  return left.controllerId === right.controllerId
}

/**
 * Whether a party may edit the quest's reward and acceptance criteria.
 * @param facts - the quest facts.
 * @param actor - the caller.
 * @returns true only for the publisher before a claim.
 */
export function canEditQuest(facts: QuestFacts, actor: Party): boolean {
  return facts.publisherId === actor.personId && isQuestEditable(facts.status)
}

/**
 * Whether a party may cancel a quest and have its hold released.
 * @param facts - the quest facts.
 * @param actor - the caller.
 * @returns true for the publisher in a non-final state.
 */
export function canCancelQuest(facts: QuestFacts, actor: Party): boolean {
  if (facts.publisherId !== actor.personId) return false
  return facts.status !== 'settled' && facts.status !== 'refunded'
}

/**
 * Whether a party may submit the delivery.
 * @param facts - the quest facts.
 * @param actor - the caller.
 * @returns true only for the current claimant in `claimed`.
 */
export function canDeliver(facts: QuestFacts, actor: Party): boolean {
  return facts.status === 'claimed' && facts.claimantId === actor.personId
}

/**
 * Whether one party is a conflicted reviewer of the quest: the publisher, the
 * claimant, or anyone sharing a controller with either.
 * @param facts - the quest facts.
 * @param reviewer - the would-be reviewer.
 * @returns true when the reviewer must recuse.
 */
export function isConflictedReviewer(facts: QuestFacts, reviewer: Party): boolean {
  if (reviewer.personId === facts.publisherId) return true
  if (reviewer.personId === facts.claimantId) return true
  if (reviewer.controllerId === facts.publisherController) return true
  return facts.claimantController !== undefined && reviewer.controllerId === facts.claimantController
}

/**
 * Whether a license still authorises a new use right now.
 * @param facts - the license facts.
 * @param now - the current epoch milliseconds.
 * @returns true when the license is active and not exhausted or expired.
 */
export function licenseUsable(facts: LicenseFacts, now: number): boolean {
  if (facts.status !== 'active') return false
  if (facts.mode === 'uses') return (facts.remainingUses ?? 0) > 0
  if (facts.mode === 'duration') return facts.expiresAt === undefined || facts.expiresAt > now
  return true
}

/**
 * Whether a skill may be mounted: its license is usable and every declared tool
 * dependency is held.
 * @param facts - the license facts.
 * @param dependenciesHeld - whether every declared tool version is held and active.
 * @param now - the current epoch milliseconds.
 * @returns true only when both conditions hold.
 */
export function canMountSkill(facts: LicenseFacts, dependenciesHeld: boolean, now: number): boolean {
  return licenseUsable(facts, now) && dependenciesHeld
}

/** The three outcomes of an allowance check. 预算额度检查的三种结果。 */
export const ALLOWANCE_DECISIONS = ['allow', 'approve', 'deny'] as const

/** One allowance decision. 一种额度判定。 */
export type AllowanceDecision = (typeof ALLOWANCE_DECISIONS)[number]

/**
 * Decide whether a person action may proceed, must wait for its user, or is
 * refused outright.
 * @param allowance - the user's limits.
 * @param total - the amount the action charges.
 * @returns `deny` above the limit, `approve` above the approval threshold.
 */
export function allowanceDecision(allowance: AllowanceFacts, total: number): AllowanceDecision {
  if (total > allowance.vcLimit) return 'deny'
  if (total > allowance.requiresApprovalAbove) return 'approve'
  return 'allow'
}
