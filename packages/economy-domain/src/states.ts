/**
 * The four state machines of the economy, expressed as transition tables.
 *
 * `states.md` gives every state and every legal edge. Those tables live here
 * verbatim, so a module asks "may this entity move from A to B" and gets a yes
 * or the exact error code the design prescribes — the rule cannot drift between
 * modules and documentation. Terminal states have no outgoing edges, which is
 * what makes "settled and refunded are mutually exclusive" structural rather
 * than a convention.
 *
 * 经济系统的四张状态机，以转移表表达。
 *
 * `states.md` 给出了每个状态与每条合法边。那些表原样住在这里，因此模块询问
 * 「该实体能否从 A 移到 B」，得到的是同意或设计规定的确切错误码——规则不会在模块与
 * 文档之间漂移。终态没有出边，这正是「已结算与已退款互斥」的结构性来源。
 *
 * @module @veren/economy-domain/states
 */

import { economyError } from './errors.ts'

/** Quest funding and delivery states (states.md §1). 任务资金与交付状态。 */
export const QUEST_STATUSES = ['draft', 'funded', 'open', 'claimed', 'submitted', 'disputed', 'settled', 'refunded'] as const

/** One quest state. 一种任务状态。 */
export type QuestStatus = (typeof QUEST_STATUSES)[number]

/** Quest edges: a missing edge is an illegal transition. 任务边：缺失的边即非法转移。 */
export const QUEST_EDGES: Readonly<Record<QuestStatus, readonly QuestStatus[]>> = {
  draft: ['funded'],
  funded: ['open', 'refunded'],
  open: ['claimed', 'refunded'],
  claimed: ['submitted', 'refunded'],
  submitted: ['settled', 'disputed', 'refunded'],
  disputed: ['settled', 'refunded'],
  settled: [],
  refunded: [],
}

/** Order states (states.md §2). 订单状态。 */
export const ORDER_STATUSES = ['quoted', 'expired', 'paid', 'recovery', 'granted', 'refunded'] as const

/** One order state. 一种订单状态。 */
export type OrderStatus = (typeof ORDER_STATUSES)[number]

/** Order edges. 订单边。 */
export const ORDER_EDGES: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  quoted: ['paid', 'expired'],
  expired: [],
  paid: ['granted', 'recovery'],
  recovery: ['granted'],
  granted: ['refunded'],
  refunded: [],
}

/** Craft production states (states.md §3). 生产单状态。 */
export const CRAFT_STATUSES = ['draft', 'funded', 'testing', 'review', 'published', 'rejected', 'delisted'] as const

/** One craft state. 一种生产单状态。 */
export type CraftStatus = (typeof CRAFT_STATUSES)[number]

/** Craft edges; `published → delisted` keeps the record and stops new assemblies. 生产单边。 */
export const CRAFT_EDGES: Readonly<Record<CraftStatus, readonly CraftStatus[]>> = {
  draft: ['funded'],
  funded: ['testing'],
  testing: ['review', 'rejected'],
  review: ['published', 'rejected'],
  published: ['delisted'],
  rejected: [],
  delisted: [],
}

/** License states (states.md §4). 授权状态。 */
export const LICENSE_STATUSES = ['active', 'exhausted', 'revoked'] as const

/** One license state. 一种授权状态。 */
export type LicenseStatus = (typeof LICENSE_STATUSES)[number]

/** License edges: a terminal license is never reactivated; a replacement is a new license. 授权边。 */
export const LICENSE_EDGES: Readonly<Record<LicenseStatus, readonly LicenseStatus[]>> = {
  active: ['exhausted', 'revoked'],
  exhausted: [],
  revoked: [],
}

/** The four license modes. 四种授权方式。 */
export const LICENSE_MODES = ['permanent', 'uses', 'duration'] as const

/** One license mode. 一种授权方式。 */
export type LicenseMode = (typeof LICENSE_MODES)[number]

/**
 * Whether one table allows an edge.
 * @param edges - the transition table.
 * @param from - the current state.
 * @param to - the requested state.
 * @returns true when the edge exists.
 */
export function canTransition<S extends string>(edges: Readonly<Record<S, readonly S[]>>, from: S, to: S): boolean {
  return edges[from].includes(to)
}

/**
 * Assert one legal edge, refusing a terminal state outright.
 * @param edges - the transition table.
 * @param from - the current state.
 * @param to - the requested state.
 * @param label - the entity name for the failure message.
 * @throws EconomyError `ECON_STATE_CONFLICT` when the edge does not exist.
 */
export function assertTransition<S extends string>(
  edges: Readonly<Record<S, readonly S[]>>,
  from: S,
  to: S,
  label: string,
): void {
  if (canTransition(edges, from, to)) return
  throw economyError('stateConflict', `${label} cannot move from ${from} to ${to}`, {
    field: `${label}.status`,
    extra: { from, to },
  })
}

/**
 * Whether a quest state is final: no money or status may change any more.
 * @param status - the quest state.
 * @returns true for `settled` and `refunded`.
 */
export function isQuestFinal(status: QuestStatus): boolean {
  return status === 'settled' || status === 'refunded'
}

/**
 * Whether a quest may still be edited by its publisher.
 * @param status - the quest state.
 * @returns true before anyone claimed it.
 */
export function isQuestEditable(status: QuestStatus): boolean {
  return status === 'draft' || status === 'funded' || status === 'open'
}
