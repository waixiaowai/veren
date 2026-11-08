/**
 * `@veren/mail-notify`：任务完成时由宿主自动发出通知，不必等智能体记得去报。
 *
 * 本插件不定义通知内容模型，也不拥有投递逻辑：它只把任务中心的完成事件翻译成
 * `@veren/mail` 的 `station-notice` 触发。邮件服务按令牌在投递时刻解析，
 * mail 缺席时本插件照常加载、只是一条通知也不发（与 crawler 回执同一纪律）。
 *
 * 会话收束的汇报**不在这里**。事件只能证明"某个会话结束了"，说不出"这轮干了
 * 什么"；那种总结只有模型写得出来，所以它由 skill 指导模型主动调用 `mail_send`
 * 完成，而不是由本插件在 flush 时拼一句状态文本。
 *
 * `@veren/mail-notify`: the host sends a notice when a task completes, without
 * waiting for an agent to remember.
 *
 * This plugin defines no notification content model and owns no delivery
 * logic: it translates the task center's completion event into `@veren/mail`'s
 * `station-notice` trigger. The mail service resolves by token at delivery
 * time, so with mail absent the plugin still loads and simply stays silent —
 * the same discipline as the crawler receipt.
 *
 * The closing summary of a session is **not** here. An event can only establish
 * "some session ended"; it cannot say what the work amounted to, and only the
 * model can write that. The skill therefore instructs the model to call
 * `mail_send` itself, instead of this plugin composing a status line at flush
 * time.
 *
 * @module @veren/mail-notify
 */

import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { watchTaskCompletion } from './events.ts'
import type { NoticeSettings } from './notices.ts'

/** 插件名。 / Plugin name. */
export const name = 'mailNotify'

/** 本插件不提供任何服务。 / This plugin provides no service. */
export const provide = [] as const

/**
 * 插件配置：发给谁、走哪条工作流。全部是可变的部署选择。
 * Plugin config: to whom, and over which workflow. Every field is a deployment-varying choice.
 */
export interface Config {
  /** 任务完成时是否通知。 / Whether a finished task sends a notice. */
  readonly notifyOnTaskComplete: boolean
  /** 工作流触发标识，默认 `station-notice`。 / The workflow trigger identifier; defaults to `station-notice`. */
  readonly workflow: string
  /** 收件人标识列表，默认站长的 `host`。 / Recipient identifiers; defaults to the station owner's `host`. */
  readonly recipients: readonly string[]
}

/** 配置 schema。 / The config schema. */
export const Config: z<Config> = z.object({
  notifyOnTaskComplete: z.boolean().default(true),
  workflow: z.string().default('station-notice'),
  recipients: z.array(z.string()).default(['host']),
}) as z<Config>

/**
 * 装配插件：按配置订阅任务完成，卸载即注销。
 * Apply the plugin: subscribe to task completion when enabled, unsubscribing on unload.
 *
 * @param ctx - 宿主上下文 / the host context
 * @param config - 已校验的插件配置 / the validated plugin configuration
 */
export const apply = (ctx: Context, config: Config): void => {
  const settings: NoticeSettings = { workflow: config.workflow, recipients: config.recipients }
  if (config.notifyOnTaskComplete) {
    ctx.effect(() => watchTaskCompletion(ctx, settings), 'mail-notify:task-completion')
  }
}

export { deliverNotice, type NoticeOutcome, type NoticeSettings } from './notices.ts'
export { taskCompletionNotice, truncate, type NoticePayload } from './payload.ts'
