/**
 * The notify module: turning what happened into something a member can read.
 *
 * notify.md describes this as an 外围域 with one absolute promise — 通知失败不阻断
 * 任何主流程 — and that promise is enforced by construction rather than by
 * discipline: `sendNotice` never rethrows, its in-site write and its delivery log
 * each sit inside their own guard, and the mail attempt is the only thing whose
 * failure is reported at all. A caller can therefore fire a notice from inside a
 * business path without ever learning whether it worked.
 *
 * 通知模块：把发生的事变成成员能读到的东西。
 *
 * notify.md 把它描述为外围域，带一条绝对的承诺——通知失败不阻断任何主流程——这条承诺由构造而不是由纪律保证：
 * `sendNotice` 永不重抛，它的站内信写入与投递日志各自在自己的守卫里，邮件尝试是唯一会报告失败的环节。因此调用方
 * 可以在业务路径里直接发出通知，而永远不需要知道它是否成功。
 *
 * @module @veren/forum-notify
 */

export type {
  MailDraft, MailTransport, MessagePage, MessageView, NotifyCommand, NotifyDeps, NotifyStore,
  RecipientFacts, ThrottleStore,
} from './ports.ts'

export { absoluteLink, detailPathOf } from './links.ts'

export type { NotifyOutcome } from './send.ts'
export { sendNotice, subjectOf } from './send.ts'

export {
  markAllRead, messagePage, MESSAGE_PAGE_MAX, MESSAGE_PAGE_SIZE, unreadCount,
} from './inbox.ts'
