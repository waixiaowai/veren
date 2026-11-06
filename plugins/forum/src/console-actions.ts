/**
 * The console's write actions: what an operator does to a topic after reading the list.
 *
 * The permission rules for these routes already existed in `@veren/forum-access` — `dashboard.topic.
 * audit`, `.recommend`, `.sticky`, `.solve`, `.delete` — but no route implemented them, so the rules
 * guarded nothing. This module makes them guard something.
 *
 * Each action is one column write scoped by id. They are separate functions rather than one
 * parameterised "set whatever" call because the permission codes differ per action: a member who
 * may recommend a topic must not thereby be able to delete it.
 *
 * 运营台的写动作：运营者在读完列表之后对一条话题做的事。
 *
 * 这些路由的权限规则早已存在于 `@veren/forum-access`——`dashboard.topic.audit`、`.recommend`、
 * `.sticky`、`.solve`、`.delete`——但没有任何路由实现它们，于是那些规则什么也没守住。本模块让它们守住东西。
 *
 * 每个动作都是按编号限定的一次列写入。它们写成独立函数而不是一个参数化的「随便设点什么」，因为权限码按动作区分：
 * 一个有权推荐话题的成员不该因此也能删除它。
 *
 * @module @veren/forum/console-actions
 */

import type { DataSource } from '@veren/orm'
import { domainError } from '@veren/forum-domain'

/** One console action the site serves. 站点服务的一个运营台动作。 */
export interface ConsoleAction {
  /** The URL segment after `/api/admin/topic/`. `/api/admin/topic/` 之后的路径段。 */
  readonly segment: string
  /** The column it writes, and the value it writes for the enabling direction. 它写入的列，以及启用方向写入的值。 */
  readonly column: string
  /** What the enabling direction means, for the refusal text. 启用方向的含义，用于拒绝文案。 */
  readonly label: string
}

/** Every console topic action, in the order the API serves them. API 服务顺序的每个话题动作。 */
export const CONSOLE_TOPIC_ACTIONS: readonly ConsoleAction[] = [
  { segment: 'audit', column: 'status', label: '审核通过' },
  { segment: 'recommend', column: 'recommend', label: '推荐' },
  { segment: 'sticky', column: 'sticky', label: '置顶' },
  { segment: 'solve', column: 'qa_status', label: '设为已解决' },
  { segment: 'delete', column: 'status', label: '删除' },
  { segment: 'restore', column: 'status', label: '恢复' },
]

/**
 * The value one action writes.
 *
 * Three kinds of column are involved, and they do not take the same kind of value: `status` is the
 * content code, `qa_status` is a two-word state, and the rest are boolean flags. Writing `true`
 * into `qa_status` would store a value nothing else in the site can read.
 * 一个动作写入的值。
 *
 * 涉及三类列，它们接受的值不相同：`status` 是内容状态码，`qa_status` 是两个字的状态词，其余是布尔标记。往
 * `qa_status` 里写 `true` 会存下一个站点别处读不懂的值。
 * @param action - the action being taken.
 * @param enabled - whether the operator is turning the flag on.
 * @returns the value the column receives.
 */
function valueFor(action: ConsoleAction, enabled: boolean): unknown {
  // 内容状态码：0 已发布、1 已删除、2 待审核。
  // Content status: 0 published, 1 deleted, 2 pending review.
  if (action.segment === 'delete') return 1
  if (action.segment === 'restore' || action.segment === 'audit') return 0
  if (action.column === 'qa_status') return enabled ? 'solved' : 'unsolved'
  return enabled
}

/**
 * Apply one console action to one topic.
 *
 * The `enabled` flag only matters for the flag columns; audit and restore always move the topic
 * toward published, because "un-audit a topic" is a different decision with its own code.
 * 对一条话题施加一个运营台动作。
 *
 * `enabled` 只对标记列有意义；审核与恢复总是把话题推向已发布，因为「撤销审核」是另一个决定、另一个权限码。
 * @param source - the data source, or `undefined` when the site has no database.
 * @param segment - the action's URL segment.
 * @param topicId - the topic to act on.
 * @param enabled - whether the operator is turning the flag on.
 * @returns what changed.
 */
export async function applyTopicAction(
  source: DataSource | undefined,
  segment: string,
  topicId: string,
  enabled: boolean,
): Promise<unknown> {
  const action = CONSOLE_TOPIC_ACTIONS.find(candidate => candidate.segment === segment)
  if (action === undefined) throw domainError('未知的运营动作')
  if (topicId === '') throw domainError('话题编号不能为空')
  const manager = source?.manager
  if (manager === undefined) throw domainError('站点尚未连接数据库')
  const row = await manager.findOne('Topic', { where: { id: topicId } as never }) as { id?: unknown } | undefined
  // 先确认话题存在：对一个不存在的编号「成功写入零行」与「操作生效」无法区分。
  // Confirm the topic exists first: "wrote zero rows successfully" is indistinguishable from
  // "the action took effect" when the id names nothing.
  if (row === undefined || row === null) throw domainError('话题不存在')
  const value = valueFor(action, enabled)
  await manager.update('Topic', { id: topicId } as never, { [action.column]: value } as never)
  return { topicId, action: action.segment, [action.column]: value }
}
