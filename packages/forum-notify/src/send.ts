/**
 * Sending one notice: choose the channels, isolate the failures.
 *
 * notify.md §4's pseudocode is followed literally, because its *order* is what
 * makes failures harmless: both switches are read first (so a notice nobody
 * listens to has zero side effects), the in-site write is attempted inside its
 * own try (so a message-table outage still lets the mail go out), and the mail is
 * attempted after, with its own try and its own log entry. Nothing here can throw
 * into the caller's transaction.
 *
 * 发送一条通知：选渠道、隔离失败。
 *
 * 严格按 notify.md §4 的伪代码，因为它的**顺序**正是让失败无害的原因：先读两个开关（因此没人监听的通知零副作用）、
 * 站内信写入在自己的 try 里（因此消息表故障仍能让邮件发出去）、邮件在之后尝试，有自己的 try 和自己的日志行。
 * 这里没有任何东西能把异常抛进调用方的事务。
 *
 * @module @veren/forum-notify/send
 */

import type { ConfigService } from '@veren/forum-config'
import type { MessageType } from '@veren/forum-domain'
import { absoluteLink, detailPathOf } from './links.ts'
import type { NotifyCommand, NotifyDeps, ThrottleStore } from './ports.ts'

/** What one notice actually did. 一条通知实际做了什么。 */
export interface NotifyOutcome {
  /** Whether an in-site message was written. 是否写入了站内信。 */
  readonly inSite: boolean
  /** Why the mail was or was not attempted. 邮件被尝试或未被尝试的原因。 */
  readonly email: 'sent' | 'failed' | 'switched-off' | 'no-address' | 'throttled'
}

/**
 * Send one notice through whichever channels are open.
 *
 * The returned outcome is for logging and tests only — a caller must never branch
 * on it, because the design's contract is that notification failure changes
 * nothing about the content that caused it.
 * 通过开着的渠道发送一条通知。返回的结果只用于日志与测试——调用方绝不能据它分支，因为设计的契约是通知失败不改变
 * 引起它的内容。
 * @param deps - store, transport, clock and lookups.
 * @param throttle - the address-keyed throttle.
 * @param config - the configuration service.
 * @param command - what to say and to whom.
 * @returns what happened on each channel.
 */
export async function sendNotice(
  deps: NotifyDeps,
  throttle: ThrottleStore,
  config: ConfigService,
  command: NotifyCommand,
): Promise<NotifyOutcome> {
  const snapshot = await config.snapshot()
  const channels = snapshot.notice[command.type]
  if (!channels.site && !channels.email) return { inSite: false, email: 'switched-off' }

  const inSite = channels.site ? await writeInSite(deps, command) : false
  if (!channels.email) return { inSite, email: 'switched-off' }

  const recipient = await deps.store.recipient(command.to)
  if (recipient?.email === null || recipient?.email === undefined || recipient.email === '') {
    return { inSite, email: 'no-address' }
  }
  const address = recipient.email.toLowerCase()
  const last = await throttle.lastNotifiedAt(address)
  const interval = snapshot.emailNoticeIntervalSeconds
  if (interval > 0 && last !== undefined && deps.now() - last < interval * 1000) {
    return { inSite, email: 'throttled' }
  }

  const delivered = await deliver(deps, throttle, snapshot.site.title, address, command)
  return { inSite, email: delivered }
}

/**
 * Write the in-site message, swallowing a storage failure by design.
 * @param deps - the notification seams.
 * @param command - what to say.
 * @returns whether a row landed.
 */
async function writeInSite(deps: NotifyDeps, command: NotifyCommand): Promise<boolean> {
  try {
    await deps.store.insertMessage({
      id: deps.mintId(),
      fromId: command.from,
      recipientId: command.to,
      type: command.type,
      title: command.title,
      content: command.content ?? '',
      quote: command.quote ?? '',
      at: deps.now(),
    })
    return true
  } catch {
    // 站内信失败仍尝试邮件（notify.md §4 失败分支），因此这里不重新抛出。
    // An in-site failure still attempts the mail, so the error is not rethrown.
    return false
  }
}

/**
 * Attempt the mail and log the result either way.
 * @param deps - the notification seams.
 * @param throttle - the address throttle.
 * @param siteTitle - the site title, prefixed to the subject.
 * @param address - the lower-cased recipient address.
 * @param command - what to say.
 * @returns whether the attempt succeeded.
 */
async function deliver(
  deps: NotifyDeps,
  throttle: ThrottleStore,
  siteTitle: string,
  address: string,
  command: NotifyCommand,
): Promise<'sent' | 'failed'> {
  const subject = subjectOf(siteTitle, command.title)
  const path = detailPathOf(command.type, command.extra ?? {})
  try {
    await deps.mail.send({
      to: address,
      subject,
      title: command.title,
      content: command.content ?? command.title,
      quote: command.quote ?? '',
      action: { title: deps.detailsLabel(), href: absoluteLink(deps.baseUrl(), path) },
    })
    await throttle.markNotified(address, deps.now())
    await logSafely(deps, { toEmail: address, subject, bizType: command.type, status: 'sent' })
    return 'sent'
  } catch (error: unknown) {
    await logSafely(deps, {
      toEmail: address,
      subject,
      bizType: command.type,
      status: 'failed',
      errorMessage: describe(error),
    })
    return 'failed'
  }
}

/**
 * Write one delivery-log row, swallowing a log failure too.
 *
 * A log that fails to write must not turn a successful delivery into a failure,
 * and must not throw into a path that is already handling an error.
 * 写一条投递日志行，日志失败同样被吞掉。写不进去的日志不能把成功投递变成失败，也不能抛进一个已经在处理错误的路径。
 * @param deps - the notification seams.
 * @param input - the attempt.
 */
async function logSafely(
  deps: NotifyDeps,
  input: {
    readonly toEmail: string
    readonly subject: string
    readonly bizType: MessageType
    readonly status: 'sent' | 'failed'
    readonly errorMessage?: string | undefined
  },
): Promise<void> {
  try {
    await deps.store.logEmail({ ...input, at: deps.now() })
  } catch {
    // 日志失败只影响可观测性，不影响业务。
    // A log failure only affects observability, never the business.
  }
}

/**
 * Compose the mail subject, following notify.md's 「站点标题 - 通知标题」 rule.
 * @param siteTitle - the site title, possibly empty.
 * @param title - the notice's title.
 * @returns the subject line.
 */
export function subjectOf(siteTitle: string, title: string): string {
  return [siteTitle.trim(), title.trim()].filter(part => part !== '').join(' - ')
}

/**
 * Render a caught value as a short log reason.
 * @param error - the caught value.
 * @returns a human-readable reason.
 */
function describe(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}
