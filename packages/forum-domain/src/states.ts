/**
 * The content state machines, expressed as transition tables rather than prose.
 *
 * states.md gives every state, action, actor, condition and failure code. Those
 * tables live here verbatim: a module asks "may this actor move this content
 * from A to B" and gets a yes or the exact error code the design prescribes,
 * so the rule cannot drift between modules and documentation.
 *
 * 内容状态机，以转移表而不是散文表达。
 *
 * states.md 给出了每个状态、动作、执行者、条件与失败码。那些表原样住在这里：模块询问
 * 「该执行者能否把这条内容从 A 移到 B」，得到的是同意，或设计规定的确切错误码，规则因此
 * 不会在模块与文档之间漂移。
 *
 * @module @veren/forum-domain/states
 */

import { domainError, ForumError, type ErrorKind } from './errors.ts'

/** Publication state shared by topics, tweets, questions and articles. 话题、动态、问答与文章共用的发布状态。 */
export const CONTENT_STATUSES = ['published', 'deleted', 'pendingReview'] as const

/** One publication state. 一种发布状态。 */
export type ContentStatus = (typeof CONTENT_STATUSES)[number]

/** Numeric value stored for each publication state (data.md §3.1). 每种发布状态存储的数字值。 */
export const CONTENT_STATUS_CODES: Readonly<Record<ContentStatus, number>> = {
  published: 0,
  deleted: 1,
  pendingReview: 2,
}

/** Question state, orthogonal to publication state (states.md §2). 问答状态，与发布状态正交。 */
export const QA_STATUSES = ['unsolved', 'solved'] as const

/** One question state. 一种问答状态。 */
export type QaStatus = (typeof QA_STATUSES)[number]

/** Report handling state (states.md §3). 举报处置状态。 */
export const REPORT_STATUSES = ['pending', 'confirmed', 'rejected'] as const

/** One report state. 一种举报状态。 */
export type ReportStatus = (typeof REPORT_STATUSES)[number]

/** Numeric value stored for each report state. 每种举报状态存储的数字值。 */
export const REPORT_STATUS_CODES: Readonly<Record<ReportStatus, number>> = {
  pending: 0,
  confirmed: 1,
  rejected: 2,
}

/** Who is asking to perform a transition. 是谁请求执行该转移。 */
export const ACTOR_KINDS = ['member', 'author', 'owner', 'admin', 'system'] as const

/**
 * The actor vocabulary: an anonymous visitor, the content's own author, a
 * member holding the required permission code, the owner (short-circuits every
 * check), or the system itself.
 * 执行者词汇：匿名访客、内容作者本人、持有所需权限码的成员、站长（短路一切判定），
 * 或系统自身。
 */
export type ActorKind = (typeof ACTOR_KINDS)[number]

/** One legal transition of a piece of content. 一条内容的一条合法转移。 */
export interface ContentTransition {
  /** Source state, or `null` for creation. 起始状态，创建时为 `null`。 */
  readonly from: ContentStatus | null
  /** The action's stable name. 动作的稳定名称。 */
  readonly action: 'publish' | 'approve' | 'reject' | 'edit' | 'delete' | 'restore'
  /** Actor kinds allowed to take it. 允许执行它的执行者。 */
  readonly actors: readonly ActorKind[]
  /** Resulting state. 目标状态。 */
  readonly to: ContentStatus
  /** Code returned when the actor is not allowed. 执行者不被允许时返回的码。 */
  readonly refusal: ErrorKind
}

/**
 * The topic/article transition table (states.md §1).
 *
 * Deleting a pending item is "reject"; restoring a deleted one is the same edge
 * backwards, and an author may never restore.
 * 话题与文章的转移表（states.md §1）。删除待审核项即「驳回」；恢复已删除项是同一条边的
 * 反向，且作者永远不能恢复。
 */
export const CONTENT_TRANSITIONS: readonly ContentTransition[] = [
  { from: null, action: 'publish', actors: ['author'], to: 'published', refusal: 'notLogin' },
  { from: null, action: 'publish', actors: ['author'], to: 'pendingReview', refusal: 'notLogin' },
  { from: 'pendingReview', action: 'approve', actors: ['admin', 'owner'], to: 'published', refusal: 'noPermission' },
  { from: 'pendingReview', action: 'reject', actors: ['admin', 'owner'], to: 'deleted', refusal: 'noPermission' },
  { from: 'published', action: 'delete', actors: ['author', 'admin', 'owner'], to: 'deleted', refusal: 'noPermission' },
  { from: 'deleted', action: 'restore', actors: ['admin', 'owner'], to: 'published', refusal: 'noPermission' },
  { from: 'published', action: 'edit', actors: ['author', 'owner'], to: 'published', refusal: 'noPermission' },
  { from: 'published', action: 'approve', actors: ['admin', 'owner'], to: 'published', refusal: 'noPermission' },
]

/**
 * Whether a content status is visible to the public surface.
 *
 * Pending review is *not* public (architecture key decision 3): lists, indexes
 * and counters must all exclude it until approval.
 * 内容状态是否对公开面可见。待审核**不可见**（架构关键决策 3）：列表、索引与计数在审核通过前
 * 一律排除它。
 * @param status - the content's current state.
 * @returns true only for published content.
 */
export function isPublicContent(status: ContentStatus): boolean {
  return status === 'published'
}

/**
 * Resolve one transition, or explain why it is refused.
 *
 * An edge that does not exist at all (for example editing a pending item) is a
 * generic rejection with a reason, because the design refuses it as a domain
 * rule rather than as a permission failure.
 * 解析一条转移，或解释为何被拒。完全不存在的那条边（例如编辑待审核内容）返回带原因的通用
 * 拒绝，因为设计把它当作领域规则而非权限失败。
 * @param from - current state, `null` for creation.
 * @param action - the action being attempted.
 * @param actor - who is attempting it.
 * @returns the target state.
 * @throws ForumError - when the edge does not exist or the actor is not allowed.
 */
export function resolveContentTransition(
  from: ContentStatus | null,
  action: ContentTransition['action'],
  actor: ActorKind,
): ContentStatus {
  const edge = CONTENT_TRANSITIONS.find(item => item.from === from && item.action === action)
  if (edge === undefined) {
    // permissions.md §4：拒绝不泄露目标资源的状态。把内部状态名写进给用户看的信息里，等于告诉调用方这条内容
    // 正处于待审核——这正是拒绝本该隐藏的事实。因此拒绝只说「现在不能」，不说「因为它是 X 状态」。
    // permissions.md §4: a refusal must not leak the target's state. Naming the internal
    // status in the message tells the caller this item is pending review — exactly the
    // fact the refusal is meant to hide. So the refusal says "not now", not "because it
    // is in state X".
    throw domainError('当前状态不支持该操作')
  }
  if (!edge.actors.includes(actor)) throw new ForumError(edge.refusal, '没有操作权限')
  return edge.to
}

/** One legal question transition. 一条问答的合法转移。 */
export interface QuestionTransition {
  /** Source question state. 起始问答状态。 */
  readonly from: QaStatus
  /** The action's stable name. 动作的稳定名称。 */
  readonly action: 'accept' | 'revoke' | 'forceSolve' | 'forceUnsolve'
  /** Actor kinds allowed to take it. 允许执行它的执行者。 */
  readonly actors: readonly ActorKind[]
  /** Resulting question state. 目标问答状态。 */
  readonly to: QaStatus
  /** Whether accepting pays the bounty out. 采纳是否发放悬赏。 */
  readonly paysBounty: boolean
  /** Whether revoking must reverse a previously paid bounty. 取消是否必须冲正此前已发放的悬赏。 */
  readonly reversesBounty: boolean
}

/**
 * The question transition table (states.md §2).
 *
 * Forced changes are the administrator's correction path: they change state and
 * never move points, so a mistaken click cannot mint score.
 * 问答转移表（states.md §2）。强制改判是管理员的纠错路径：只改状态、永不动积分，因此误点
 * 不会凭空产生积分。
 */
export const QUESTION_TRANSITIONS: readonly QuestionTransition[] = [
  { from: 'unsolved', action: 'accept', actors: ['author', 'admin', 'owner'], to: 'solved', paysBounty: true, reversesBounty: false },
  { from: 'solved', action: 'revoke', actors: ['author', 'admin', 'owner'], to: 'unsolved', paysBounty: false, reversesBounty: true },
  { from: 'solved', action: 'accept', actors: ['author', 'admin', 'owner'], to: 'solved', paysBounty: true, reversesBounty: true },
  { from: 'unsolved', action: 'forceSolve', actors: ['admin', 'owner'], to: 'solved', paysBounty: false, reversesBounty: false },
  { from: 'solved', action: 'forceUnsolve', actors: ['admin', 'owner'], to: 'unsolved', paysBounty: false, reversesBounty: false },
]

/**
 * Resolve one question transition, or explain why it is refused.
 * @param from - current question state.
 * @param action - the action being attempted.
 * @param actor - who is attempting it.
 * @returns the matching transition.
 * @throws ForumError - when the edge does not exist or the actor is not allowed.
 */
export function resolveQuestionTransition(
  from: QaStatus,
  action: QuestionTransition['action'],
  actor: ActorKind,
): QuestionTransition {
  const edge = QUESTION_TRANSITIONS.find(item => item.from === from && item.action === action)
  if (edge === undefined) throw domainError(`「${from}」状态的问答不能执行「${action}」`)
  if (!edge.actors.includes(actor)) throw new ForumError('noPermission', '没有操作权限')
  return edge
}

/** Whether a target state is reachable from a source state by any action. 由任一动作是否可从起始状态到达目标状态。 */
export function canReachReport(from: ReportStatus, to: ReportStatus): boolean {
  if (from === to) return true
  const edges: Readonly<Record<ReportStatus, readonly ReportStatus[]>> = {
    pending: ['confirmed', 'rejected'],
    confirmed: ['rejected'],
    rejected: ['confirmed'],
  }
  return edges[from].includes(to)
}

/**
 * Whether a derived value is expired, computed from a deadline and a clock.
 *
 * Votes and observation windows are derived, never stored (states.md §5), so a
 * broken scheduler cannot leave a stale flag behind.
 * 派生值是否已过期，由截止时间与时钟计算。投票与观察期都是派生而非存储（states.md §5），
 * 因此调度器故障不会留下陈旧标记。
 * @param deadline - epoch milliseconds; `0` means "never expires".
 * @param now - current epoch milliseconds.
 * @returns true when the deadline has passed.
 */
export function isExpired(deadline: number, now: number): boolean {
  return deadline !== 0 && deadline <= now
}
