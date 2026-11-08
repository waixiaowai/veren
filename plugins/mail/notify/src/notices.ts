/**
 * 投递面：一次通知的全部失败都不外溢。
 *
 * 通知是锦上添花：任务完成、会话结束这些事实本身已经落定，一条发不出去的通知
 * 绝不能把它们变成失败。因此这里的门面只返回"发了/没发"，失败只记一行日志。
 * 这与 `plugins/crawler/src/notice.ts` 的回执纪律一致。
 *
 * The delivery face: no notice failure ever escapes.
 *
 * A notice is a bonus. The facts that triggered it — a finished task, a closed
 * session — are already settled, and a notification that could not be sent must
 * never turn them into a failure. This face therefore reports sent-or-not and
 * logs failures on one line, matching the receipt discipline of
 * `plugins/crawler/src/notice.ts`.
 *
 * @module @veren/mail-notify/notices
 */

import type { Context } from '@deepseek-ai/cordis'
import { defineToken, get, type Token } from '@veren/core'
import type { MailService, TriggerRecipient } from '@veren/mail'
import type { NoticePayload } from './payload.ts'

/**
 * 邮件服务令牌：契约名与 @veren/mail 的 `MailServiceToken`（'mailService'）一致。
 * 此处刻意不做运行时导入该包的服务类，装与不装 mail 都不影响本插件加载。
 *
 * The mail service token: the contract name equals @veren/mail's
 * `MailServiceToken` ('mailService'). The service class is deliberately never
 * imported at runtime, so this plugin loads with or without mail.
 */
const MailServiceName: Token<MailService> = defineToken<MailService>('mailService')

/**
 * 通知结果：`sent` 表示触发被受理，`absent` 表示宿主没有邮件服务，`skipped` 表示没有可用收件人。
 * 注意受理不等于投递——投递结果是执行链自己的事实，要看活动视图。
 *
 * The notice outcome: `sent` means the trigger was accepted, `absent` means the
 * host has no mail service, and `skipped` means no recipient was available.
 * Accepted is not delivered — delivery is the chain's own fact, read from the
 * activity view.
 */
export type NoticeOutcome = 'sent' | 'absent' | 'skipped'

/** 投递设置：触发标识与收件人，来自插件配置。 / Delivery settings: trigger and recipients, from plugin config. */
export interface NoticeSettings {
  /** 工作流触发标识 / the workflow trigger identifier */
  readonly workflow: string
  /** 收件人标识列表 / the recipient identifiers */
  readonly recipients: readonly string[]
}

/**
 * 把收件人标识列表投影成服务要求的联合类型。
 * Project recipient identifiers onto the union the service requires.
 *
 * @param recipients - 收件人标识 / the recipient identifiers
 * @returns 服务要求的收件人列表 / the recipients the service accepts
 */
function toRecipients(recipients: readonly string[]): TriggerRecipient[] {
  return recipients.map((subscriberId) => ({ kind: 'subscriber' as const, subscriberId }))
}

/**
 * 投递一条通知。
 * Deliver one notice.
 *
 * @param ctx - 宿主上下文 / the host context
 * @param settings - 投递设置 / the delivery settings
 * @param payload - 通知载荷 / the notice payload
 * @param transactionId - 幂等标识；重放同一标识会被拒绝而不是重复投递 / idempotency id; a repeat is refused rather than delivered twice
 * @param sourceSessionId - 触发来自的会话，用于"打开来源"导航 / the session it came from, for "open the source" navigation
 * @returns 投递结果 / the outcome
 */
export async function deliverNotice(
  ctx: Context,
  settings: NoticeSettings,
  payload: NoticePayload,
  transactionId: string,
  sourceSessionId?: string,
): Promise<NoticeOutcome> {
  const mail = get(ctx, MailServiceName)
  if (mail === undefined) return 'absent'
  if (settings.recipients.length === 0) return 'skipped'
  try {
    const result = await mail.trigger({
      name: settings.workflow,
      payload: { ...payload },
      to: toRecipients(settings.recipients),
      transactionId,
      ...(sourceSessionId === undefined ? {} : { sourceSessionId }),
    })
    return result.acceptance === 'PROCESSED' ? 'sent' : 'skipped'
  } catch (error: unknown) {
    // 通知失败只记日志：触发它的事实已经落定，不能因一条通知而回头失败。
    // A notice failure logs only: its triggering fact is settled and must not fail retroactively.
    ctx.logger.warn('[veren-mail-notify] %s notice failed: %s', payload.title, String(error))
    return 'skipped'
  }
}
