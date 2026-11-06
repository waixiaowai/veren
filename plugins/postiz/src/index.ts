/**
 * `@veren/postiz` 插件入口：注册「内容排期发布」应用（定义 → 工具 → 页面）
 * + 发布执行队列（effects）+ 补偿扫描。
 *
 * 装配次序（faces 与队列的铰链是 QueueHolder）：
 * 1. 开域 + 备渠道注册表；2. faces 组装（workflows 走延迟绑定）；
 * 3. 打开 deliver 队列并绑作业体；4. 单一 effect 收线注册应用/工具/页面；
 * 5. 起泵与补偿扫描。依赖全部显式声明（G13）。
 *
 * The @veren/postiz plugin entry: registers the scheduling & publishing app
 * plus the delivery queue and the compensation sweep. The assembly order runs
 * through a QueueHolder hinge; all dependencies are declared (G13).
 * @module @veren/postiz
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@veren/app-registry'
import type {} from '@veren/page-registry'
import type {} from '@veren/task-center'
import { APP_DEFINITION, APP_ID } from './app.ts'
import { ChannelRegistry } from './channel/registry.ts'
import { Config, DEFAULTS } from './config.ts'
import type { PostizConfig } from './config.ts'
import { openDeliverQueue, startKickCadence, createWorkflowRegistry, type QueueHolder } from './scheduling/workflows.ts'
import type { PostizPayloadMap } from './scheduling/workflows.ts'
import { sweep, SWEEP_INTERVAL_MS } from './delivery/compensate.ts'
import { runDeliveryJob, type RunnerFaces } from './delivery/runner.ts'
import type { DeliveryPayload } from './domain/inputs.ts'
import { notifyFailed, notifyPublished, notifyReconnectRequired } from './notify/notify.ts'
import { advanceRepeat } from './scheduling/repeat.ts'
import type { PostRow } from './store/rows.ts'
import { PublishingStorage } from './store/store.ts'
import { assembleFaces, DEFAULT_ORG, type PostizFaces } from './runtime.ts'
import { suggestSlotOf } from './scheduling/when.ts'
import { bindPostizRuntime } from './pages.ts'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import { createPostizReadTools, type ReadToolBindings } from './tools.ts'
import { createPostizWriteTools, type WriteToolBindings } from './tools-write.ts'
import { createPostizChannelTools, type ChannelToolBindings } from './tools-channel.ts'
import type { PromptSlot } from './tools-shared.ts'

/** SlotSuggestion → 工具规范值 / a SlotSuggestion → the tool's canonical value */
function slotOf(suggestion: { publishAtUtc: string; basis: 'configured' | 'fallback' }): PromptSlot {
  return { kind: 'data', data: { publishAtUtc: suggestion.publishAtUtc, basis: suggestion.basis } }
}

import { CalendarPage, CalendarMeta } from './page-calendar.tsx'
import { PostPage, PostMeta } from './page-post.tsx'

export { Config }
export const name = 'veren-postiz'

/** 四个宿主服务全部显式声明 / the four host services declared explicitly */
export const inject = ['apps', 'pageRegistry', 'storageDomain', 'taskCenter']
export const provide = []

/**
 * 装配本插件：开域 → 组面 → 队列与作业体 → 应用/页面注册 → 泵与扫描。
 * Assembles the plugin: open the domain → the faces → the queue and its job
 * body → the app/pages registration → the pump and the sweep.
 */
export const apply = async (ctx: Context, rawConfig: unknown): Promise<void> => {
  const config = resolveConfig(rawConfig)
  const storage = new PublishingStorage()
  await storage.open(ctx)
  const registry = new ChannelRegistry()
  registry.registerBuiltins()
  try {
    await assemble(ctx, config, storage, registry)
  } catch (error: unknown) {
    await storage.close()
    throw error
  }
  ctx.effect(() => () => storage.close(), 'postiz:storage')
}

/** 解析出完整配置（缺省补齐） / resolves the full config (defaults fill in) */
function resolveConfig(rawConfig: unknown): PostizConfig {
  const partial = (rawConfig ?? {}) as Partial<PostizConfig>
  return {
    graceMs: partial.graceMs ?? DEFAULTS.graceMs,
    sweepIntervalMs: partial.sweepIntervalMs ?? DEFAULTS.sweepIntervalMs,
    kickIntervalMs: partial.kickIntervalMs ?? DEFAULTS.kickIntervalMs,
  }
}

/** 装配主体（faces 先于队列；作业体经持有者取队列）/
 * the assembly body (the faces precede the queue; the job body takes the queue through the holder) */
async function assemble(ctx: Context, config: PostizConfig, storage: PublishingStorage, registry: ChannelRegistry): Promise<void> {
  const hold: QueueHolder = {}
  const workflows = createWorkflowRegistry(hold)
  const faces = assembleFaces({
    storage,
    registry,
    workflows,
    notifyReconnect: async (row, reason) => {
      await notifyReconnectRequired(ctx.taskCenter, row, reason)
    },
  })
  const queue = await openDeliverQueue(storage.jobsTable(), (payload) => runJob(ctx, faces, hold, payload))
  hold.current = queue
  wireApp(ctx, faces)
  startKickCadence(ctx, queue)
  startSweep(ctx, config, storage, queue)
  startChannelRenewal(ctx, faces)
  ctx.effect(() => async () => { await queue.drain() }, 'postiz:queue-drain')
}

/** 渠道续期节拍（5 分钟扫一次到期令牌，SY7/C4 的前置保障）/
 * the channel-renewal cadence (scans expiring tokens every 5 minutes; SY7/C4's early warning) */
const RENEWAL_TICK_MS = 5 * 60_000

/** 续期节拍器：interval 挂 fiber effect，卸载自动清 / the renewal ticker: the interval hangs on a fiber effect, cleared at unload */
function startChannelRenewal(ctx: Context, faces: PostizFaces): void {
  ctx.effect(() => {
    const handle = globalThis.setInterval(() => {
      void faces.channelFaces.renew().catch((error: unknown) => {
        ctx.logger.warn(`postiz: the token renewal scan failed: ${String(error)}`)
      })
    }, RENEWAL_TICK_MS)
    return () => { globalThis.clearInterval(handle) }
  }, 'postiz:channel-renewal')
}

/** 作业体接线：faces 组装 + Notify 绑定 + requeue 直通队列 / the job body's wiring: the faces assembly, the notify binding, the requeue straight to the queue */
async function runJob(ctx: Context, faces: PostizFaces, hold: QueueHolder, payload: DeliveryPayload): Promise<void> {
  await runDeliveryJob(runnerFacesOf(ctx, faces, hold), payload)
}

/** RunnerFaces 组装 / assembles the RunnerFaces */
function runnerFacesOf(ctx: Context, faces: PostizFaces, hold: QueueHolder): RunnerFaces {
  return {
    store: faces.storage,
    adapterOf: (identifier) => faces.registry.adapterOf(identifier),
    notifyPublished: async (root, receipt) => { await notifyPublished(ctx.taskCenter, root, receipt) },
    notifyFailed: async (row, code, message) => { await notifyFailed(ctx.taskCenter, row, code, message) },
    advanceRepeat: async (root) => await advanceRepeatOf(faces, root),
    requeue: async (next) => { await holdQueueOf(hold).enqueue('deliver', next.rootPostId, next) },
    refreshIntegration: (integration) => faces.channelFaces.refreshForRetry(integration),
    nowUtc: () => new Date().toISOString(),
  }
}

/** 队列 effects 类型的本文件别名（一次真实来源）/
 * this file's alias for the queue's effects type (a single truthful source) */
type QueueEffects = import('@veren/effects').Effects<PostizPayloadMap>

/** 持有者的队列（未开即装配错误 fail loud）/ the holder's queue (unopened = an assembly error, fail loud) */
function holdQueueOf(hold: QueueHolder): QueueEffects {
  const queue = hold.current
  if (queue === undefined) throw new Error('[postiz] the deliver queue is not open yet')
  return queue
}

/** 重复链推进：下一次发生的作业独立登记（父作业结束不回收子作业）/
 * the repeat-chain advance: the next occurrence registers independently (a parent job never reclaims its child) */
async function advanceRepeatOf(faces: PostizFaces, root: PostRow): Promise<boolean> {
  return await advanceRepeat(faces.workflows, root, Date.now())
}

/** 单一 effect 收线（G13 规则 3）：定义 → 工具 → 页面；失败逆序回滚 /
 * the single effect owns the wiring (G13 rule 3): definition → tools → pages; failures roll back in reverse */
function wireApp(ctx: Context, faces: PostizFaces): void {
  ctx.effect(() => {
    const done: Array<() => void> = []
    try {
      done.push(ctx.apps.register(APP_DEFINITION, ctx))
      bindPostizRuntime({ tools: fullTools(faces), store: { posts: () => faces.storage.posts() } })
      const pages = ctx.apps.pages(APP_ID, ctx)
      done.push(pages.register(CalendarPage, CalendarMeta))
      done.push(pages.register(PostPage, PostMeta))
    } catch (error: unknown) {
      for (const dispose of done.reverse()) dispose()
      throw error
    }
    return () => undefined
  }, 'postiz:app')
}

/** 工具绑定：读 + 写 + 渠道治理，全部换全名 / the tool bindings: reads, writes and channel governance, all renamed to full names */
function fullTools(faces: PostizFaces): ToolDefinition[] {
  const read: ReadToolBindings = {
    store: faces.storage,
    registry: faces.registry,
    suggestSlot: (integrationId, organizationId): PromptSlot => slotOf(suggestSlotOf({ store: faces.storage }, integrationId, organizationId)),
  }
  const write: WriteToolBindings = {
    submit: (input) => faces.submitBound(input),
    schedule: (request) => faces.scheduleBound(request),
    deletePost: (organizationId, rootPostId) => faces.deleteBound(organizationId, rootPostId),
    providerOf: (integrationId, organizationId) => faces.providerOf(integrationId, organizationId),
  }
  const channel: ChannelToolBindings = {
    organizationId: DEFAULT_ORG,
    beginAuthorization: (providerIdentifier) => faces.channelFaces.beginAuthorization(DEFAULT_ORG, providerIdentifier),
    completeAuthorization: (stateToken, code) => faces.channelFaces.completeAuthorization(DEFAULT_ORG, stateToken, code),
    applyAction: (channelId, action) => faces.channelFaces.applyAction(DEFAULT_ORG, channelId, action),
    renew: () => faces.channelFaces.renew(),
    quota: () => faces.channelFaces.quotaOf(DEFAULT_ORG),
  }
  return [
    ...createPostizReadTools(read),
    ...createPostizWriteTools(write),
    ...createPostizChannelTools(channel),
  ].map(renameToolFull)
}

/** 全名改造（postiz__<本地名>）/ renames to the full name (`postiz__<localName>`) */
function renameToolFull(tool: ToolDefinition): ToolDefinition {
  return { ...tool, name: `postiz__${tool.name}` }
}

/** 补偿扫描的周期驱动（fiber effect 挂 interval；卸载自动清）/
 * the sweep's cadence driver (the interval hangs on a fiber effect; cleared at unload) */
function startSweep(ctx: Context, config: PostizConfig, storage: PublishingStorage, queue: QueueEffects): void {
  ctx.effect(() => {
    const handle = globalThis.setInterval(() => { void sweepOnce(ctx, config, storage, queue) }, config.sweepIntervalMs || SWEEP_INTERVAL_MS)
    return () => { globalThis.clearInterval(handle) }
  }, 'postiz:compensation-sweep')
}

/** 跑一轮补偿；失败只记录（补偿本身不抛） / runs one sweep; failures only log (a sweep never throws) */
async function sweepOnce(ctx: Context, config: PostizConfig, storage: PublishingStorage, queue: QueueEffects): Promise<void> {
  try {
    const result = await sweep({ store: storage, queue, graceMs: config.graceMs, nowMs: () => Date.now() })
    if (result.requeued.length > 0) ctx.logger.info(`postiz: sweep re-queued ${result.requeued.length} job(s)`)
  } catch (error: unknown) {
    ctx.logger.warn(`postiz: the sweep failed: ${String(error)}`)
  }
}
