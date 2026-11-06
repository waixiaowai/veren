/**
 * 作业登记面：`@veren/effects` 的 deliver 队列绑定。
 * 键 = 内容根标识（与作业号一一对应）；重复登记（改期）先 cancel 再 enqueue，
 * 两条 waiting 行不可能并存——"冲突即替换"的引擎语义由此复现。
 * The workflow registry: binds `@veren/effects`' deliver queue. A key = the
 * content root (matching the job id one-to-one); a re-registration cancels
 * then enqueues, so two waiting rows never coexist ("conflict replaces").
 * @module @veren/postiz/scheduling/workflows
 */
import { Effects, kvEffectStorage } from '@veren/effects'
import type { EffectPayloadMap, Effects as EffectsQueue } from '@veren/effects'
import type { Context } from '@deepseek-ai/cordis'
import type { DeliveryPayload, WorkflowRegistry } from '../domain/inputs.ts'
import type { WebhookPayloadRef } from '../webhook/handler.ts'
import { WEBHOOK_RETRY_MS } from '../webhook/handler.ts'
import type { MailPayloadRef } from '../notify/mail-handler.ts'
import type { MediaPayloadRef } from '../media/library.ts'
import { MEDIA_RETRY_MS } from '../media/library.ts'
import { MAIL_RETRY_MS } from '../notify/mail-handler.ts'

/** deliver 队列的家（域表名固定，与 task-center 的 effects 域同法）/
 * the deliver queue's home (a fixed table name, the same way as task-center's effects domain) */
export const JOBS_TABLE = 'jobs'

/** 作业行的载荷类型（索引签名满足 EffectPayloadMap 约束）/
 * the job rows' payload type (the index signature satisfies the EffectPayloadMap constraint) */
export type PostizPayloadMap = {
  readonly deliver: DeliveryPayload
  /** 一次 Webhook 投递（载荷只有投递记录 id）/ one webhook delivery (the payload is only the record id) */
  readonly webhook: WebhookPayloadRef
  /** 一次邮件发送（载荷只有发件箱行 id）/ one mail send (the payload is only the outbox row id) */
  readonly mail: MailPayloadRef
  /** 一次媒体转码（载荷只有素材 id）/ one media processing pass (the payload is only the asset id) */
  readonly media: MediaPayloadRef
} & EffectPayloadMap

/** 重复发生作业键的后缀形状 / the repeat-occurrence job key's suffix shape */
export function repeatJobKey(rootPostId: string, occurrence: number): string {
  return `${rootPostId}#r${occurrence}`
}

/**
 * 打开 deliver 队列并把 handler 装上，然后**立刻 start()**：effects 核在未 start 时
 * 不派发任何行，只 kick 不 start 会让所有作业静默停在等待态（真机 E2E 抓到的缺陷）。
 * `now` 注入只为测试推进时刻（生产用真实时钟）。
 * Opens the deliver queue, hangs the handler, then **starts it immediately**: the
 * effects core dispatches nothing until `start()`, so kicking without starting
 * leaves every job silently waiting (caught by the real-node E2E). `now` exists
 * only so tests can advance the clock (production uses the real one).
 */
export async function openDeliverQueue(
  table: Parameters<typeof kvEffectStorage>[0],
  handle: (payload: DeliveryPayload, key: string) => Promise<void>,
  options: {
    readonly now?: () => number
    /** Webhook 投递的处理体（缺省=本部署不接 Webhook）/ the webhook handler (absent = this deployment takes no webhooks) */
    readonly webhook?: (payload: WebhookPayloadRef) => Promise<void>
    /** 邮件发送的处理体（缺省=本部署不发邮件）/ the mail handler (absent = this deployment sends no mail) */
    readonly mail?: (payload: MailPayloadRef) => Promise<void>
    /** 媒体转码的处理体（缺省=本部署不转码）/ the media handler (absent = this deployment processes no media) */
    readonly media?: (payload: MediaPayloadRef) => Promise<void>
  } = {},
): Promise<EffectsQueue<PostizPayloadMap>> {
  const queue = await Effects.open<PostizPayloadMap>(kvEffectStorage(table), { now: options.now })
  queue.handle('deliver', handle, { retry: [DELAY_TICK_MS, DELAY_TICK_MS] })
  if (options.webhook !== undefined) queue.handle('webhook', options.webhook, { retry: [WEBHOOK_RETRY_MS, WEBHOOK_RETRY_MS] })
  if (options.mail !== undefined) queue.handle('mail', options.mail, { retry: [MAIL_RETRY_MS, MAIL_RETRY_MS] })
  if (options.media !== undefined) queue.handle('media', options.media, { retry: [MEDIA_RETRY_MS, MEDIA_RETRY_MS] })
  queue.start()
  return queue
}

/** Later 暂缓的重跑节拍（30s）：触发延迟 ≤60s 的目标值 / the Later re-run cadence (30s): the ≤60s trigger-latency target */
export const DELAY_TICK_MS = 30_000

/** effects 的 kick 节拍（2s，跨重启的行经 storage.load 续传）/ the effects kick cadence (2s; a restart resumes rows from storage.load) */
export const KICK_TICK_MS = 2_000

/**
 * 装配层的 kick 节拍器：interval 挂 fiber effect，卸载自动清。
 * The assembly's kick cadence: the interval hangs on a fiber effect, cleared at unload.
 */
export function startKickCadence(ctx: Context, queue: EffectsQueue<PostizPayloadMap>): void {
  ctx.effect(() => {
    const handle = globalThis.setInterval(() => { queue.kick() }, KICK_TICK_MS)
    return () => { globalThis.clearInterval(handle) }
  }, 'postiz:effects-kick')
}

/**
 * 队列持有者（faces 与队列解耦的铰链：faces 组装早于 open，队列晚于 handler）。
 * The queue holder (the hinge decoupling faces from the queue: the faces
 * assemble before the queue opens, and the queue only arrives once its
 * handler exists).
 */
export interface QueueHolder {
  current?: EffectsQueue<PostizPayloadMap>
}

/**
 * 排期侧的 WorkflowRegistry 实现（经持有者延迟绑定真实队列）。
 * The scheduling side's WorkflowRegistry impl (bindings resolve through the holder).
 */
export function createWorkflowRegistry(hold: QueueHolder): WorkflowRegistry & {
  enqueueOccurrence: (rootPostId: string, occurrence: number, waitMs: number) => Promise<void>
} {
  const queue = (): EffectsQueue<PostizPayloadMap> => {
    const found = hold.current
    if (found === undefined) throw new Error('[postiz] the deliver queue is not open yet')
    return found
  }
  return {
    async start(rootPostId: string, publishAtUtc: string): Promise<boolean> {
      try {
        await queue().enqueue('deliver', rootPostId, { rootPostId, stage: 'send' })
        void publishAtUtc /* publishAt 存库；作业只带根 id——发布库是唯一事实 */
        return true
      } catch {
        return false
      }
    },
    async terminateByPostId(rootPostId: string): Promise<void> {
      await queue().cancel('deliver', rootPostId)
    },
    async enqueueOccurrence(rootPostId: string, occurrence: number, waitMs: number): Promise<void> {
      await queue().enqueue('deliver', repeatJobKey(rootPostId, occurrence), { rootPostId, stage: 'send', dueAtUtc: new Date(Date.now() + waitMs).toISOString() })
    },
  }
}
