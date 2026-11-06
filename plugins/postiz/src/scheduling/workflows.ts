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

/** deliver 队列的家（域表名固定，与 task-center 的 effects 域同法）/
 * the deliver queue's home (a fixed table name, the same way as task-center's effects domain) */
export const JOBS_TABLE = 'jobs'

/** 作业行的载荷类型（索引签名满足 EffectPayloadMap 约束）/
 * the job rows' payload type (the index signature satisfies the EffectPayloadMap constraint) */
export type PostizPayloadMap = { readonly deliver: DeliveryPayload } & EffectPayloadMap

/** 重复发生作业键的后缀形状 / the repeat-occurrence job key's suffix shape */
export function repeatJobKey(rootPostId: string, occurrence: number): string {
  return `${rootPostId}#r${occurrence}`
}

/**
 * 打开 deliver 队列并把 handler 装上；start() 与 kick 节拍由装配层驱动。
 * `now` 注入只为测试推进时刻（生产用真实时钟）。
 * Opens the deliver queue and hangs the handler; the assembly drives `start()`
 * and the kick cadence. `now` exists only so tests can advance the clock
 * (production uses the real one).
 */
export async function openDeliverQueue(
  table: Parameters<typeof kvEffectStorage>[0],
  handle: (payload: DeliveryPayload, key: string) => Promise<void>,
  options: { readonly now?: () => number } = {},
): Promise<EffectsQueue<PostizPayloadMap>> {
  const queue = await Effects.open<PostizPayloadMap>(kvEffectStorage(table), { now: options.now })
  queue.handle('deliver', handle, { retry: [DELAY_TICK_MS, DELAY_TICK_MS] })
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
