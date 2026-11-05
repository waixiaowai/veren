/**
 * The notify module's seams: messages, mail delivery, the delivery log and the
 * recipient lookup.
 *
 * The mail seam is a narrow function rather than an SMTP client because notify.md
 * treats delivery as an outbound attempt whose only observable is its log entry —
 * the module never retries, never inspects a connection, and never lets a failure
 * escape into the caller's transaction.
 *
 * 通知模块的接缝：站内信、邮件投递、投递日志与收件人查找。
 *
 * 邮件接缝是窄函数而不是 SMTP 客户端，因为 notify.md 把投递视为一次出站尝试，其唯一可观测物是日志行——本模块
 * 从不重试、不检查连接，也绝不让失败逸出到调用方的事务里。
 *
 * @module @veren/forum-notify/ports
 */

import type { MemberId, MessageId, MessageType, Timestamp } from '@veren/forum-domain'

/** One message as the panel lists it (notify.md §3). 面板列出的一条消息（notify.md §3）。 */
export interface MessageView {
  readonly id: MessageId
  readonly type: MessageType
  readonly title: string
  readonly content: string
  readonly quote: string
  readonly status: 'unread' | 'read'
  readonly createTime: Timestamp
}

/** One page of messages. 一页消息。 */
export interface MessagePage {
  readonly items: readonly MessageView[]
  /** The cursor for the next page; `''` when exhausted. 下一页游标；穷尽时为 `''`。 */
  readonly nextCursor: string
  readonly hasMore: boolean
}

/** What the caller asks notify to say. 调用方要求通知说什么。 */
export interface NotifyCommand {
  /** The member who caused it; `null` for a system notice. 引起它的成员；系统通知为 `null`。 */
  readonly from: MemberId | null
  readonly to: MemberId
  readonly type: MessageType
  readonly title: string
  readonly content?: string | undefined
  /** A quoted excerpt, when the notice is about a reply. 回复类通知携带的引用摘录。 */
  readonly quote?: string | undefined
  /** Extra facts the detail link is derived from. 详情链接所依据的附加事实。 */
  readonly extra?: Readonly<Record<string, string | number>> | undefined
}

/** The recipient facts a channel decision needs. 渠道决策所需的收件人事实。 */
export interface RecipientFacts {
  readonly email: string | null
}

/** One mail to send. 一封待发邮件。 */
export interface MailDraft {
  readonly to: string
  readonly subject: string
  readonly title: string
  readonly content: string
  readonly quote: string
  /** The action button the template renders. 模板渲染的按钮。 */
  readonly action: { readonly title: string; readonly href: string }
}

/** Where notification state lives. 通知状态所在之处. */
export interface NotifyStore {
  /**
   * Insert one in-site message.
   * @param input - the message to store.
   * @returns the stored id.
   */
  insertMessage(input: {
    readonly id: MessageId
    readonly fromId: MemberId | null
    readonly recipientId: MemberId
    readonly type: MessageType
    readonly title: string
    readonly content: string
    readonly quote: string
    readonly at: Timestamp
  }): Promise<MessageId>
  /**
   * Read one member's email address, or `null` when none is on file.
   * @param memberId - the recipient.
   * @returns its facts, or `undefined` when the member is gone.
   */
  recipient(memberId: MemberId): Promise<RecipientFacts | undefined>
  /**
   * Record one mail delivery attempt.
   * @param input - the attempt.
   */
  logEmail(input: {
    readonly toEmail: string
    readonly subject: string
    readonly bizType: MessageType | 'verify.email' | 'reset.password'
    readonly status: 'sent' | 'failed'
    readonly errorMessage?: string | undefined
    readonly at: Timestamp
  }): Promise<void>
  /**
   * Count a member's unread messages.
   * @param memberId - the member.
   * @returns the count.
   */
  unreadCount(memberId: MemberId): Promise<number>
  /**
   * Read one page of a member's messages, newest first.
   * @param memberId - the member.
   * @param cursor - the cursor from the previous page, or `''` for the first.
   * @param limit - the page size.
   * @returns the page.
   */
  page(memberId: MemberId, cursor: string, limit: number): Promise<MessagePage>
  /**
   * Mark every message of a member read.
   * @param memberId - the member.
   * @returns how many were changed.
   */
  markAllRead(memberId: MemberId): Promise<number>
}

/** The mail transport, as notify sees it. notify 视角下的邮件传输。 */
export interface MailTransport {
  /**
   * Attempt one delivery; throwing is how it reports failure.
   * @param draft - the mail.
   */
  send(draft: MailDraft): Promise<void>
}

/** The seams notify needs besides configuration. 通知除配置外所需的接缝。 */
export interface NotifyDeps {
  readonly store: NotifyStore
  readonly mail: MailTransport
  /** Current epoch milliseconds. 当前毫秒时间戳。 */
  readonly now: () => Timestamp
  /** Mint a message id. 生成消息 id。 */
  readonly mintId: () => MessageId
  /** The site's outward address prefix, for detail links. 站点对外地址前缀，用于详情链接。 */
  readonly baseUrl: () => string
  /** A lookup of the site title, for mail subjects. 站点标题查找，用于邮件主题。 */
  readonly siteTitle: () => Promise<string>
  /** The localised label of the details button. 详情按钮的本地化文案。 */
  readonly detailsLabel: () => string
  /** Localised titles per message type. 按消息类型的本地化标题。 */
  readonly titleOf: (type: MessageType) => string
}

/**
 * The throttle clock: how recently an address was mailed.
 *
 * A separate seam because notify.md's throttle is keyed by *address*, not by
 * member — two accounts sharing one mailbox must not each get a mail.
 * 节流时钟：某个地址最近一次被投递的时间。单独成接缝，因为 notify.md 的节流按**地址**而不是按成员——共用一个
 * 邮箱的两个账号不应各自收到一封。
 */
export interface ThrottleStore {
  /**
   * Read when an address was last notified.
   * @param email - the lower-cased address.
   * @returns the instant, or `undefined` when never.
   */
  lastNotifiedAt(email: string): Promise<number | undefined>
  /**
   * Record that an address was notified now.
   * @param email - the lower-cased address.
   * @param at - the instant.
   */
  markNotified(email: string, at: number): Promise<void>
}
