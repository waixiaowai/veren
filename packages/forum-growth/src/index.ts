/**
 * The growth module: behaviour in, progress and rewards out.
 *
 * growth.md gives this module one boundary that the header states plainly — 它是
 * 外围域，只消费事件与配置，不改写业务内容 — and that boundary is enforced by
 * construction here: the engine's only inputs are a member id and an event type,
 * and its only outputs go through `GrowthStore`. Nothing in this package can
 * reach a topic, a comment or a member profile.
 *
 * 成长模块：行为进，进度与奖励出。
 *
 * growth.md 给本模块的边界在章首写得很直白——它是外围域，只消费事件与配置，不改写业务内容——这里
 * 用构造来强制这条边界：引擎的唯一输入是成员编号与事件类型，唯一输出经 `GrowthStore`。本包中的任何
 * 东西都触达不到话题、评论或成员资料。
 *
 * @module @veren/forum-growth
 */

export type {
  CompletionGrant, CompletionOutcome, GrowthStore, LevelDefinition, TaskDefinition, TaskProgressRecord,
} from './ports.ts'

export { BASE_LEVEL, crossedMilestone, levelFor, levelProgressOf, MILESTONE_LEVEL } from './levels.ts'

export type { EventOutcome, TaskOutcome } from './engine.ts'
export { GrowthEngine, levelFromExp } from './engine.ts'

/**
 * The behaviour events growth reacts to, as growth.md §2 names them.
 *
 * Kept as a value so a publisher can be checked against it — an event nobody
 * subscribes to is a silently missing reward, which is exactly the class of bug
 * that only shows up months later.
 * growth.md §2 点名的、成长会响应的行为事件。写成值因此发布方可以对照校验——无人订阅的事件就是悄悄
 * 缺失的奖励，正是那种几个月后才暴露的缺陷。
 */
export const GROWTH_EVENTS = [
  'topic.created', 'comment.created', 'content.liked', 'content.favorited',
  'member.followed', 'member.login', 'checkin.created', 'qa.answer.accepted',
  'level.up', 'badge.granted',
] as const

/** One behaviour event growth reacts to. 成长响应的一种行为事件。 */
export type GrowthEvent = (typeof GROWTH_EVENTS)[number]
