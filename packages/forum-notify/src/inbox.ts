/**
 * Reading and clearing a member's inbox.
 *
 * notify.md §3 promises three reads — unread count, a cursor page, and one-click
 * mark-all-read — and the design treats unread state as a *fact* rather than a
 * derivation (states.md §5), so it is the one notification attribute stored rather
 * than computed.
 *
 * 读取并清空成员的收件箱。
 *
 * notify.md §3 承诺三种读取——未读数、游标分页、一键全部已读——且设计把未读状态当作**事实**而不是派生值
 * （states.md §5），因此它是通知中唯一存储而非计算的属性。
 */

import type { MemberId } from '@veren/forum-domain'
import type { MessagePage, NotifyStore } from './ports.ts'

/** The default page size, matching api.md's cursor convention. 默认页大小，与 api.md 的游标约定一致。 */
export const MESSAGE_PAGE_SIZE = 20

/** The largest page the panel may ask for. 面板可请求的最大页. */
export const MESSAGE_PAGE_MAX = 50

/**
 * Read a member's unread count.
 * @param store - the notification store.
 * @param memberId - the member.
 * @returns the count.
 */
export async function unreadCount(store: NotifyStore, memberId: MemberId): Promise<number> {
  return store.unreadCount(memberId)
}

/**
 * Read one page of a member's messages.
 *
 * The limit is clamped rather than refused: a client asking for 500 gets the
 * maximum, because an out-of-range page size is a UI bug, not a reason to deny
 * someone their inbox.
 * 读取成员消息的一页。上限被夹紧而不是拒绝：请求 500 条的客户端拿到最大值，因为越界的页大小是界面缺陷，不是
 * 拒绝某人查看收件箱的理由。
 * @param store - the notification store.
 * @param memberId - the member.
 * @param cursor - the cursor from the previous page, or `''`.
 * @param limit - the requested page size.
 * @returns the page.
 */
export async function messagePage(
  store: NotifyStore,
  memberId: MemberId,
  cursor = '',
  limit = MESSAGE_PAGE_SIZE,
): Promise<MessagePage> {
  const size = Math.min(MESSAGE_PAGE_MAX, Math.max(1, Math.trunc(limit)))
  return store.page(memberId, cursor, size)
}

/**
 * Mark every message read and report how many changed.
 * @param store - the notification store.
 * @param memberId - the member.
 * @returns how many messages flipped to read.
 */
export async function markAllRead(store: NotifyStore, memberId: MemberId): Promise<number> {
  return store.markAllRead(memberId)
}
