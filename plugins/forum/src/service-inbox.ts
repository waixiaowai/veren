/**
 * The member's inbox write side: marking messages read.
 *
 * The read side lives in `service-reads-live` and reads the `messages` table directly; this
 * module writes the one column that read interprets. There is no notify store here on purpose —
 * sending a message is the trust and engage packages' job, and this end only owns "the recipient
 * has seen it".
 *
 * 成员的收件箱写侧：把消息标记为已读。
 *
 * 读侧在 `service-reads-live` 里，直接读 `messages` 表；本模块写那一列被读取所解释的状态。这里刻意没有 notify 存储
 * ——发消息是 trust 与 engage 包的事，这一端只拥有「收件人已看见」。
 *
 * @module @veren/forum/service-inbox
 */

import type { DataSource } from '@veren/orm'
import type { Principal } from '@veren/forum-access'
import { domainError, type ActorId } from '@veren/forum-domain'

/** The messages table as the store registers it. 存储注册的消息表名。 */
const TABLE = 'Message'

/** The read status code. 已读状态码。 */
const READ = 1

/** The unread status code. 未读状态码。 */
const UNREAD = 0

/**
 * Mark every unread message of one member as read.
 *
 * Scoped by recipient rather than by id: the caller's own inbox is the only set of messages they
 * may mark, and taking the set from the session means a crafted id cannot reach another member's
 * inbox.
 * 把一位成员的全部未读消息标为已读。按收件人限定而不是按编号：调用方只能标记自己的收件箱，而集合取自会话，意味着构造
 * 出来的编号无法触及他人的收件箱。
 * @param source - the open data source.
 * @param memberId - the recipient.
 * @returns how many messages changed.
 */
export async function markAllReadOver(source: DataSource | undefined, memberId: MemberId | string): Promise<unknown> {
  if (String(memberId) === '') throw domainError('请先登录')
  const manager = source?.manager
  if (manager === undefined) return { marked: 0 }
  const rows = await manager.find(TABLE, {
    where: { recipient_id: String(memberId), status: UNREAD } as never,
  }).catch(() => [])
  for (const row of rows) {
    const id = String((row as { id?: unknown }).id ?? '')
    if (id === '') continue
    await manager.update(TABLE, { id }, { status: READ }).catch(() => undefined)
  }
  return { marked: rows.length }
}

/**
 * Mark one message read.
 *
 * Ownership is part of the criterion rather than a separate check: a message belonging to
 * somebody else simply does not match, so the answer is the same as for a message that does not
 * exist — which is exactly what a caller probing ids should learn.
 * 把一条消息标为已读。归属是条件的一部分而不是另一次检查：属于别人的消息根本匹配不上，于是答案与「消息不存在」相同——
 * 这正是探测编号的调用方该学到的。
 * @param source - the open data source.
 * @param memberId - the recipient.
 * @param messageId - the message.
 * @returns whether it changed.
 */
export async function markReadOver(
  source: DataSource | undefined,
  memberId: MemberId | string,
  messageId: string,
): Promise<unknown> {
  const manager = source?.manager
  if (manager === undefined) return { marked: 0 }
  const criteria = { id: messageId, recipient_id: String(memberId) }
  const existing = await manager.findOne(TABLE, { where: criteria as never })
  if (existing === null || existing === undefined) return { marked: 0 }
  await manager.update(TABLE, criteria, { status: READ })
  return { marked: 1 }
}

/**
 * The inbox route table rows, exported so `routes.ts` stays about community and console.
 * 收件箱路由表行，导出使 `routes.ts` 保持只讲社区与运营台。
 */
export const INBOX_ROUTE_ROWS: readonly { readonly key: string, readonly method: 'GET' | 'POST', readonly pattern: string, readonly public: boolean }[] = [
  { key: 'user.markAllRead', method: 'POST', pattern: '/api/user/messages/read_all', public: false },
  { key: 'user.markRead', method: 'POST', pattern: '/api/user/messages/read/:id', public: false },
]

/**
 * The inbox route handlers, keyed as the route table keys them.
 * 收件箱的路由处理器，按路由表的键命名。
 */
export const INBOX_HANDLERS: Readonly<Record<string, (
  input: { readonly principal: { readonly memberId: string } | null, readonly params: Readonly<Record<string, string>> },
  service: { inboxWrite: (action: 'all' | 'one', memberId: string, id?: string) => Promise<unknown> },
) => Promise<unknown>>> = {
  'user.markAllRead': async (input, service) => await service.inboxWrite('all', String(input.principal?.authorId ?? '')),
  'user.markRead': async (input, service) =>
    await service.inboxWrite('one', String(input.principal?.authorId ?? ''), input.params.id),
}
