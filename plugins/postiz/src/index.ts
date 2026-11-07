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
import { dispatchWebhookEvent, publicWebhookOf, upsertWebhook } from './webhook/dispatch.ts'
import type { WebhookEvent } from './store/rows.ts'
import { WEBHOOK_EVENTS } from './store/rows.ts'
import { runWebhookDelivery } from './webhook/handler.ts'
import { enqueueMail, defaultPreference } from './notify/mail.ts'
import { createLogTransport, runMailSend } from './notify/mail-handler.ts'
import { advanceRepeat } from './scheduling/repeat.ts'
import type { PostRow } from './store/rows.ts'
import { PublishingStorage } from './store/store.ts'
import { assembleFaces, DEFAULT_ORG, type PostizFaces } from './runtime.ts'
import { mountGateway } from './http/mount.ts'
import type { GatewayFaces } from './http/routes.ts'
import type { PlanTier } from './billing/quota.ts'
import { effectivePlan, quotaSnapshot } from './billing/quota.ts'
import { suggestSlotOf } from './scheduling/when.ts'
import { bindPostizRuntime } from './pages.ts'
import type { ChannelRowLite, MediaRowLite, MemberRowLite, PublishingStorageLite, QuotaLite } from './pages.ts'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import { createPostizReadTools, type ReadToolBindings } from './tools.ts'
import { createPostizWriteTools, type WriteToolBindings } from './tools-write.ts'
import { createPostizChannelTools, type ChannelToolBindings } from './tools-channel.ts'
import { createPostizPeripheralTools, type PeripheralToolBindings } from './tools-peripheral.ts'
import { createPostizApiKeyTools, type ApiKeyToolBindings } from './tools-api.ts'
import { createPostizMediaTools, type MediaToolBindings } from './tools-media.ts'
import { createPostizAnalyticsTools, type AnalyticsToolBindings } from './tools-analytics.ts'
import { createPostizAutopostTools, type AutopostToolBindings } from './tools-autopost.ts'
import { createPostizWorkspaceTools, type WorkspaceToolBindings } from './tools-workspace.ts'
import { createPostizAssistantTools, type AssistantToolBindings } from './tools-assistant.ts'
import { collectGeneration, draftWeek, generateStream, quotaOf, type AssistantFaces } from './assistant/generate.ts'
import type { SubmitInput } from './domain/inputs.ts'
import { createTemplateModel } from './assistant/model.ts'
import { inviteMember, newMembershipId, publicMemberOf, setMemberState } from './workspace/members.ts'
import { addComment, commentsOf, newCommentId, resolveComment } from './workspace/comments.ts'
import type { CommentFaces, CommentView } from './workspace/comments.ts'
import type { MemberFaces } from './workspace/members.ts'
import { runRule as runAutopostRule, newRuleId, publicRuleOf } from './automation/rule.ts'
import type { RuleFaces } from './automation/rule.ts'
import { judgeWebhookAddress } from './webhook/guard.ts'
import { DomainError } from './domain/errors.ts'
import type { AutopostRuleRow } from './store/rows.ts'
import { createHttpFeedSource } from './automation/feed.ts'
import { channelAnalytics, type AnalyticsFaces } from './analytics/service.ts'
import { createDefaultProcessor, createFingerprintBlobStore, ingestMedia, listMediaOf, newMediaId, publicMediaOf, removeMedia, runMediaProcessing } from './media/library.ts'
import { createTicketService } from './media/tickets.ts'
import { RateLimiter } from './api/ratelimit.ts'
import type { PublicFaces } from './api/public.ts'
import { mintApiKey, newKeyId, publicApiKeyOf, revokeApiKey } from './api/keys.ts'
import { resendMail } from './notify/mail.ts'
import { randomBytes, randomUUID } from 'node:crypto'
import type { PromptSlot } from './tools-shared.ts'

/** SlotSuggestion → 工具规范值 / a SlotSuggestion → the tool's canonical value */
function slotOf(suggestion: { publishAtUtc: string; basis: 'configured' | 'fallback' }): PromptSlot {
  return { kind: 'data', data: { publishAtUtc: suggestion.publishAtUtc, basis: suggestion.basis } }
}

/**
 * 内置适配器装配：mock 始终在；Mastodon 只在部署给了应用凭据时才注册（渠道目录随之出现）。
 * The built-in adapter assembly: the mock is always there; Mastodon registers only
 * when the deployment supplied application credentials (and then shows up in the catalog).
 */
function builtinsOf(config: PostizConfig): { readonly mastodon?: { clientId: string, clientSecret: string, redirectUri: string, maxLength: number } } {
  const { clientId } = config.mastodon
  if (clientId === '') return {}
  const { clientSecret, redirectUri, maxLength } = config.mastodon
  return { mastodon: { clientId, clientSecret, redirectUri, maxLength } }
}

import { CalendarPage, CalendarMeta } from './page-calendar.tsx'
import { PostPage, PostMeta } from './page-post.tsx'
import { AnalyticsPage, AnalyticsMeta } from './page-analytics.tsx'
import { MediaPage as MediaLibraryPage, MediaMeta } from './page-media.tsx'
import { SettingsPage, SettingsMeta } from './page-settings.tsx'
import { PreviewPage, PreviewMeta } from './page-preview.tsx'
import { BillingPage, BillingMeta } from './page-billing.tsx'
import { AgentPage, AgentMeta } from './page-agent.tsx'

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
  registry.registerBuiltins(builtinsOf(config))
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
    mastodon: { ...DEFAULTS.mastodon, ...partial.mastodon },
    billing: { ...DEFAULTS.billing, ...partial.billing },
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
    plan: effectivePlan(config.billing.mode, config.billing.plan),
    billingMode: config.billing.mode,
  })
  const queue = await openDeliverQueue(storage.jobsTable(), (payload) => runJob(ctx, faces, hold, sides, payload), {
    webhook: (payload) => runWebhookDelivery(webhookFacesOf(ctx, storage), payload),
    mail: (payload) => runMailSend(mailFacesOf(ctx, storage), payload),
    media: (payload) => runMediaProcessing({ store: storage, processor: mediaProcessor, nowUtc: () => new Date().toISOString() }, payload.assetId),
  })
  hold.current = queue
  const sides = peripheralSidesOf(ctx, storage, hold)
  wireApp(ctx, faces, hold, effectivePlan(config.billing.mode, config.billing.plan))
  startKickCadence(ctx, queue)
  startSweep(ctx, config, storage, queue)
  startChannelRenewal(ctx, faces)
  mountGateway(
    ctx,
    gatewayFacesOf(faces, hold, effectivePlan(config.billing.mode, config.billing.plan)),
    publicFacesOf(faces, effectivePlan(config.billing.mode, config.billing.plan)),
    (request) => generateStream(assistantFacesOf(faces, effectivePlan(config.billing.mode, config.billing.plan)), { ...request, organizationId: DEFAULT_ORG }),
  )
  ctx.effect(() => async () => { await queue.drain() }, 'postiz:queue-drain')
}


/** Webhook 作业体依赖 / the webhook job's faces */
function webhookFacesOf(ctx: Context, storage: PublishingStorage) {
  return {
    store: storage,
    fetchImpl: globalThis.fetch.bind(globalThis),
    nowUtc: () => new Date().toISOString(),
    nowMs: () => Date.now(),
    logger: { warn: (message: string) => { ctx.logger.warn(message) } },
  }
}

/** 邮件作业体依赖（传输缺省=本地日志面；真实部署替换它）/ the mail job's faces (the default transport is the local log face; a real deployment swaps it) */
function mailFacesOf(ctx: Context, storage: PublishingStorage) {
  return {
    store: storage,
    transport: createLogTransport((line) => { ctx.logger.info(line) }),
    addressOf: (userId: string): string | undefined => `${userId}@localhost`,
    nowUtc: () => new Date().toISOString(),
  }
}

/** 外围触达面（Webhook 与邮件）：由通知回调驱动，失败绝不影响发布结果 /
 * the peripheral reach faces (webhooks and mail): driven from the notify callbacks; a failure never affects the publishing result */
export interface PeripheralSides {
  readonly onPublished: (row: PostRow, receipt: { platformPostId: string, releaseUrl: string }) => Promise<void>
  readonly onFailed: (row: PostRow, code: string, message: string) => Promise<void>
}

/** 组出外围触达面 / assembles the peripheral reach faces */
function peripheralSidesOf(ctx: Context, storage: PublishingStorage, hold: QueueHolder): PeripheralSides {
  const enqueueWebhook = async (event: WebhookEvent, source: Parameters<typeof dispatchWebhookEvent>[2]): Promise<void> => {
    await dispatchWebhookEvent({
      store: storage,
      enqueue: (id) => holdQueueOf(hold).enqueue('webhook', id, { deliveryId: id }),
      nowUtc: () => new Date().toISOString(),
    }, event, source)
  }
  return {
    onPublished: async (row, receipt) => {
      await enqueueWebhook('published', publishedSourceOf(row, receipt))
      await enqueueMailOf(storage, hold, publishedMailOf(row, receipt))
    },
    onFailed: async (row, code, message) => {
      await enqueueWebhook(failedEventOf(code), failedSourceOf(row, code, message))
      await enqueueMailOf(storage, hold, failedMailOf(row, code, message))
    },
  }
}

/** 成功事件的数据 / the success event's data */
function publishedSourceOf(row: PostRow, receipt: { platformPostId: string, releaseUrl: string }) {
  return {
    organizationId: row.organizationId,
    postId: row.id,
    channelId: row.integrationId,
    provider: row.providerIdentifier,
    content: row.content,
    publishAtUtc: row.publishAtUtc,
    releaseUrl: receipt.releaseUrl,
    platformPostId: receipt.platformPostId,
  }
}

/** 失败事件的数据 / the failure event's data */
function failedSourceOf(row: PostRow, code: string, message: string) {
  return {
    organizationId: row.organizationId,
    postId: row.id,
    channelId: row.integrationId,
    provider: row.providerIdentifier,
    content: row.content,
    publishAtUtc: row.publishAtUtc,
    code,
    message,
  }
}

/** 失败事件的种类：需重连单列一类 / the failure event's kind ("reconnect required" stands alone) */
function failedEventOf(code: string): WebhookEvent {
  return code === 'RECONNECT_REQUIRED' ? 'reconnect_required' : 'failed'
}

/** 成功邮件的正文 / the success mail's content */
function publishedMailOf(row: PostRow, receipt: { releaseUrl: string }) {
  return {
    organizationId: row.organizationId,
    userId: DEFAULT_ORG,
    kind: 'published' as const,
    subject: `已发布：${row.providerIdentifier}`,
    body: `内容 ${row.id} 已发布：${receipt.releaseUrl}`,
  }
}

/** 失败邮件的正文 / the failure mail's content */
function failedMailOf(row: PostRow, code: string, message: string) {
  return {
    organizationId: row.organizationId,
    userId: DEFAULT_ORG,
    kind: failedEventOf(code) === 'reconnect_required' ? 'reconnect_required' as const : 'failed' as const,
    subject: `发布失败：${row.providerIdentifier}`,
    body: message,
  }
}

/** 邮件入队（偏好默认值即"三类必达"）/ queues the mail (the default preference is "the three mandatory kinds") */
async function enqueueMailOf(
  storage: PublishingStorage,
  hold: QueueHolder,
  event: { organizationId: string, userId: string, kind: 'published' | 'failed' | 'reconnect_required', subject: string, body: string },
): Promise<void> {
  const nowUtc = new Date().toISOString()
  if (!storage.mailPreferences().some((row) => row.userId === event.userId)) {
    await storage.putMailPreference(defaultPreference(event.userId, nowUtc))
  }
  await enqueueMail({
    store: storage,
    enqueue: (id) => holdQueueOf(hold).enqueue('mail', id, { outboxId: id }),
    nowUtc: () => nowUtc,
    newId: () => `m-${String(Date.now())}-${Math.random().toString(36).slice(2, 8)}`,
  }, event)
}

/** Webhook 写入的 id/密钥生成与时钟 / the webhook write's id, secret and clock */
function webhookUpsertFacesOf() {
  return {
    newWebhookId: () => `wh-${randomUUID().slice(0, 12)}`,
    newSecret: () => randomBytes(24).toString('hex'),
    nowUtc: () => new Date().toISOString(),
  }
}

/** 公开接口面（限流器每个进程一份）/ the public interface's faces (one limiter per process) */
function publicFacesOf(faces: PostizFaces, plan: PlanTier): PublicFaces {
  return {
    store: faces.storage,
    organizationId: DEFAULT_ORG,
    plan,
    submit: (input) => faces.submitBound(input),
    limiter: sharedLimiter,
    nowUtc: () => new Date().toISOString(),
  }
}

/** 进程级限流器（装配一次，工具与网关共用计数）/ the process-wide limiter (created once; tools and gateway share its counts) */
const sharedLimiter = new RateLimiter()

/** 接口密钥工具绑定 / the API-key tool bindings */
function apiKeyBindingsOf(faces: PostizFaces): ApiKeyToolBindings {
  return {
    organizationId: DEFAULT_ORG,
    mint: async (label, limitPerMinute) => await mintApiKey({
      store: faces.storage,
      nowUtc: () => new Date().toISOString(),
      newId: newKeyId,
    }, {
      organizationId: DEFAULT_ORG,
      label,
      ...(limitPerMinute === undefined ? {} : { limitPerMinute }),
    }),
    list: () => faces.storage.apiKeys(),
    revoke: async (keyId) => {
      const row = faces.storage.apiKeys().find((entry) => entry.id === keyId && entry.organizationId === DEFAULT_ORG)
      if (row === undefined) throw new Error('VALIDATION_FAILED: 找不到该接口密钥')
      return await revokeApiKey(faces.storage, row, new Date().toISOString())
    },
  }
}

/** 重发一封失败的邮件（工具面用）/ resends one failed message (the tool face) */
async function resendMailOf(storage: PublishingStorage, hold: QueueHolder, outboxId: string): Promise<{ queued: boolean }> {
  const nowUtc = new Date().toISOString()
  const result = await resendMail({
    store: storage,
    enqueue: (id) => holdQueueOf(hold).enqueue('mail', id, { outboxId: id }),
    nowUtc: () => nowUtc,
    newId: () => `m-${nowUtc}`,
  }, outboxId, nowUtc)
  return { queued: result.queued }
}

/** 网关依赖组装：把领域面绑到 HTTP 层（业务全在领域侧）/
 * assembles the gateway's dependencies: binds the domain faces to the HTTP layer (all business lives domain-side) */
function gatewayFacesOf(faces: PostizFaces, hold: QueueHolder, plan: PlanTier): GatewayFaces {
  return {
    store: faces.storage,
    organizationId: DEFAULT_ORG,
    plan,
    submit: (input) => faces.submitBound(input),
    schedule: (request) => faces.scheduleBound(request),
    deletePost: async (rootPostId) => {
      const deleted = countGroupOf(faces.storage, DEFAULT_ORG, rootPostId)
      await faces.deleteBound(DEFAULT_ORG, rootPostId)
      return { deleted }
    },
    applyAction: (channelId, action) => faces.channelFaces.applyAction(DEFAULT_ORG, channelId, action),
    connectChannel: async (providerIdentifier, code, instanceUrl) => {
      const grant = await faces.channelFaces.beginAuthorization(DEFAULT_ORG, providerIdentifier, instanceUrl)
      return await faces.channelFaces.completeAuthorization(DEFAULT_ORG, grant.stateToken, code)
    },
    ...gatewayPeripheralOf(faces),
    ...gatewayWorkspaceOf(faces, plan),
    ...gatewayMediaOf(faces, hold),
    ...gatewayAutopostOf(faces),
    analytics: async (channelId: string, days: number | undefined) => {
      const answer = await channelAnalytics(analyticsFacesOf(faces), {
        organizationId: DEFAULT_ORG,
        channelId,
        ...(days === undefined ? {} : { days }),
      })
      return { days: answer.days, renewed: answer.renewed, series: answer.series.map((entry) => ({ ...entry })) }
    },
  }
}

/** 一个内容组的存活行数（删除前取数，供网关回答 deleted）/ the live rows of one content group (counted before deleting, for the gateway's answer)
 * @param storage - the publishing storage
 * @param organizationId - the owning organization
 * @param rootPostId - the root row id
 * @returns how many live rows the group has
 */
function countGroupOf(storage: PublishingStorage, organizationId: string, rootPostId: string): number {
  const root = storage.posts().find((row) => row.id === rootPostId && row.organizationId === organizationId && row.deletedAt === undefined)
  if (root === undefined) return 0
  return storage.posts().filter((row) => row.groupId === root.groupId && row.deletedAt === undefined).length
}

/** 网关的自动发布面 / the gateway's auto-publish face */
function gatewayAutopostOf(faces: PostizFaces) {
  return {
    autopostList: () => faces.storage.autopostRules()
      .filter((row) => row.organizationId === DEFAULT_ORG)
      .map((row) => ({ ...publicRuleOf(row) })),
    autopostSet: async (input: Record<string, unknown>) => ({
      ...publicRuleOf(await upsertAutopostRule(faces.storage, DEFAULT_ORG, ruleInputOfBody(input))),
    }),
    autopostRun: async (ruleId: string) => await runAutopostRule(ruleFacesOf(faces), ruleId),
    autopostDelete: async (ruleId: string) => {
      const row = faces.storage.autopostRules().find((entry) => entry.id === ruleId && entry.organizationId === DEFAULT_ORG)
      if (row === undefined) return { deleted: false }
      await faces.storage.deleteAutopostRule(row.id)
      return { deleted: true }
    },
  }
}

/** 网关的协作面（席位按生效档位判定，与配额视图一致）/ the gateway's workspace face (seats follow the effective tier, consistent with the quota view) */
function gatewayWorkspaceOf(faces: PostizFaces, plan: PlanTier) {
  return {
    assistantQuota: () => quotaOf(assistantFacesOf(faces, plan), DEFAULT_ORG),
    members: () => workspaceBindingsOf(faces, plan).members()
      .filter((row) => row.organizationId === DEFAULT_ORG)
      .map((row) => ({ ...publicMemberOf(row) })),
    inviteMember: async (email: string, role: string) => {
      const result = await workspaceBindingsOf(faces, plan).invite(email, role === 'ADMIN' ? 'ADMIN' : 'USER')
      return { ...publicMemberOf(result.membership), mailSent: result.mailSent }
    },
    setMemberState: async (membershipId: string, disabled: boolean) => ({
      ...publicMemberOf(await workspaceBindingsOf(faces, plan).setMemberState(membershipId, disabled ? 'DISABLED' : 'ACTIVE')),
    }),
    comments: (postId: string) => workspaceBindingsOf(faces, plan).comments(postId).map((view) => ({ ...view })),
  }
}

/** 生成模型的缺省实现（模板生成器；真实部署换成接 DSH LLM 的适配器）/ the default model (the template generator; a real deployment swaps in the DSH LLM adapter) */
const assistantModel = createTemplateModel()

/** 生成服务的依赖 / the generation service's faces */
function assistantFacesOf(faces: PostizFaces, plan: PlanTier): AssistantFaces {
  return {
    store: faces.storage,
    model: assistantModel,
    planOf: (): PlanTier => plan,
    nowUtc: () => new Date().toISOString(),
    logger: { warn: (message: string) => { console.warn(message) } },
  }
}

/** 生成工具绑定 / the generation tool bindings */
function assistantBindingsOf(faces: PostizFaces, plan: PlanTier): AssistantToolBindings {
  const assistant = assistantFacesOf(faces, plan)
  return {
    organizationId: DEFAULT_ORG,
    generate: async (input) => await collectGeneration(assistant, {
      organizationId: DEFAULT_ORG,
      channelIdentifiers: input.channelIdentifiers,
      topic: input.topic,
      locale: input.locale,
      variants: input.variants,
      ...(input.tone === undefined ? {} : { tone: input.tone }),
    }),
    draftWeek: async (input) => {
      const facesForWeek = {
        submit: (request: SubmitInput) => faces.submitBound(request),
        providerOf: (channelId: string, organizationId: string) => faces.providerOf(channelId, organizationId),
        nowUtc: () => new Date().toISOString(),
      }
      return await draftWeek(facesForWeek, { organizationId: DEFAULT_ORG, ...input })
    },
    quota: () => quotaOf(assistant, DEFAULT_ORG),
  }
}

/** 网关的外围面（Webhook、发件箱与接口密钥）/ the gateway's peripheral faces (webhooks, the outbox and the API keys) */
function gatewayPeripheralOf(faces: PostizFaces) {
  return {
    ...gatewayWebhookFacesOf(faces),
    ...gatewayApiKeyFacesOf(faces),
    mailOutbox: () => faces.storage.mailOutbox()
      .filter((row) => row.organizationId === DEFAULT_ORG)
      .sort((one, other) => other.createdAt.localeCompare(one.createdAt))
      .slice(0, 50)
      .map((row) => ({
        id: row.id, kind: row.kind, status: row.status, attempts: row.attempts,
        ...(row.lastError === undefined ? {} : { lastError: row.lastError }), createdAt: row.createdAt,
      })),
  }
}

/** 网关的 Webhook 面 / the gateway's webhook face */
function gatewayWebhookFacesOf(faces: PostizFaces) {
  return {
    webhooks: () => faces.storage.webhooks()
      .filter((row) => row.organizationId === DEFAULT_ORG)
      .map((row) => ({ ...publicWebhookOf(row) })),
    setWebhook: async (input: { readonly url: string, readonly events: readonly string[], readonly webhookId?: string, readonly enabled?: boolean }) => {
      const row = await upsertWebhook(faces.storage, DEFAULT_ORG, {
        url: input.url,
        events: input.events.filter((event): event is WebhookEvent => (WEBHOOK_EVENTS as readonly string[]).includes(event)),
        ...(input.webhookId === undefined ? {} : { webhookId: input.webhookId }),
        ...(input.enabled === undefined ? {} : { enabled: input.enabled }),
      }, webhookUpsertFacesOf())
      return { id: row.id }
    },
    deleteWebhook: async (webhookId: string) => {
      const row = faces.storage.webhooks().find((entry) => entry.id === webhookId && entry.organizationId === DEFAULT_ORG)
      if (row === undefined) return { deleted: false }
      await faces.storage.deleteWebhook(row.id)
      return { deleted: true }
    },
  }
}

/** 网关的接口密钥面 / the gateway's API-key face */
function gatewayApiKeyFacesOf(faces: PostizFaces) {
  return {
    mintApiKey: async (input: { readonly label: string, readonly limitPerMinute?: number }) => {
      const minted = await mintApiKey({
        store: faces.storage,
        nowUtc: () => new Date().toISOString(),
        newId: newKeyId,
      }, { organizationId: DEFAULT_ORG, label: input.label, ...(input.limitPerMinute === undefined ? {} : { limitPerMinute: input.limitPerMinute }) })
      return { ...publicApiKeyOf(minted.row), plaintext: minted.plaintext }
    },
    apiKeys: () => faces.storage.apiKeys()
      .filter((row) => row.organizationId === DEFAULT_ORG)
      .map((row) => ({ ...publicApiKeyOf(row) })),
    revokeApiKey: async (keyId: string) => {
      const row = faces.storage.apiKeys().find((entry) => entry.id === keyId && entry.organizationId === DEFAULT_ORG)
      if (row === undefined) throw new Error('VALIDATION_FAILED: 找不到该接口密钥')
      return { ...publicApiKeyOf(await revokeApiKey(faces.storage, row, new Date().toISOString())) }
    },
  }
}

/** 媒体转码器（进程级一份；真实部署换实现）/ the media processor (one per process; a real deployment swaps it) */
const mediaProcessor = createDefaultProcessor()

/** 媒体票券服务（只在内存；重启即失效）/ the media ticket service (memory only; a restart invalidates it) */
const mediaTickets = createTicketService()

/** 订阅源读取（进程级一份；真实部署可换成带缓存的实现）/ the feed reader (one per process; a real deployment may swap in a caching one) */
const feedSource = createHttpFeedSource()

/** 网关的媒体面 / the gateway's media face */
function gatewayMediaOf(faces: PostizFaces, hold: QueueHolder) {
  return {
    mediaList: () => listMediaOf(faces.storage, DEFAULT_ORG).map((row) => ({ ...publicMediaOf(row) })),
    mediaIngest: async (input: { readonly name: string, readonly type: 'image' | 'video', readonly fileSize?: number, readonly alt?: string, readonly source?: string }) => ({
      ...publicMediaOf(await ingestMediaOf(faces, hold, input)),
    }),
    mediaDelete: async (mediaId: string) => ({
      ...publicMediaOf(await removeMedia({ store: faces.storage, nowUtc: () => new Date().toISOString() }, DEFAULT_ORG, mediaId)),
    }),
  }
}

/** 入库一个素材（工具面与网关面共用一条路径）/ ingests one asset (the tool and gateway faces share one path) */
async function ingestMediaOf(
  faces: PostizFaces,
  hold: QueueHolder,
  input: { readonly name: string, readonly type: 'image' | 'video', readonly fileSize?: number, readonly alt?: string, readonly source?: string },
) {
  return await ingestMedia({
    store: faces.storage,
    blobs: createFingerprintBlobStore(),
    nowUtc: () => new Date().toISOString(),
    newId: newMediaId,
    enqueueProcessing: (assetId) => holdQueueOf(hold).enqueue('media', assetId, { assetId }),
  }, {
    organizationId: DEFAULT_ORG,
    source: input.source === 'url' || input.source === 'generated' ? input.source : 'file',
    name: input.name,
    type: input.type,
    ...(input.fileSize === undefined ? {} : { fileSize: input.fileSize }),
    ...(input.alt === undefined ? {} : { alt: input.alt }),
  })
}

/** 媒体工具绑定 / the media tool bindings */
function mediaBindingsOf(faces: PostizFaces, hold: QueueHolder): MediaToolBindings {
  const organizationId = DEFAULT_ORG
  return {
    organizationId,
    ingest: async (input) => await ingestMediaOf(faces, hold, { ...input, source: input.source }),
    list: () => faces.storage.media().filter((row) => row.organizationId === organizationId),
    status: (mediaId) => faces.storage.media().find((row) => row.id === mediaId && row.organizationId === organizationId),
    remove: async (mediaId) => await removeMedia({ store: faces.storage, nowUtc: () => new Date().toISOString() }, organizationId, mediaId),
    issueTicket: (purpose) => mediaTickets.issue({ organizationId, purpose, expiresInSeconds: 15 * 60 }),
    consumeTicket: (ticket) => mediaTickets.consume(ticket, organizationId),
  }
}

/** 指标服务面（令牌续期复用渠道治理的那份实现）/ the analytics service's faces (the token renewal reuses the channel-governance one) */
function analyticsFacesOf(faces: PostizFaces): AnalyticsFaces {
  return {
    store: faces.storage,
    registry: faces.registry,
    nowMs: () => Date.now(),
    refresh: (integration) => faces.channelFaces.refreshForRetry(integration),
    logger: { warn: (message: string) => { console.warn(message) } },
  }
}

/** 指标工具绑定 / the analytics tool bindings */
function analyticsBindingsOf(faces: PostizFaces): AnalyticsToolBindings {
  return {
    organizationId: DEFAULT_ORG,
    series: async (channelId, days) => await channelAnalytics(analyticsFacesOf(faces), {
      organizationId: DEFAULT_ORG,
      channelId,
      ...(days === undefined ? {} : { days }),
    }),
  }
}

/** 规则执行的依赖（与手动提交同一条链）/ the rule run's faces (the same chain as a manual submit) */
function ruleFacesOf(faces: PostizFaces): RuleFaces {
  return {
    store: faces.storage,
    feeds: feedSource,
    suggestSlot: (organizationId, fromUtc) => suggestSlotOf({ store: faces.storage }, organizationId, fromUtc),
    submit: (input) => faces.submitBound(input),
    providerOf: (channelId, organizationId) => faces.providerOf(channelId, organizationId),
    nowUtc: () => new Date().toISOString(),
    plan: DEFAULT_PLAN,
    logger: { warn: (message: string) => { console.warn(message) } },
  }
}

/** 自动发布工具绑定 / the auto-publish tool bindings */
function autopostBindingsOf(faces: PostizFaces): AutopostToolBindings {
  return {
    organizationId: DEFAULT_ORG,
    rules: () => faces.storage.autopostRules(),
    upsert: async (input) => await upsertAutopostRule(faces.storage, DEFAULT_ORG, input),
    remove: async (ruleId) => {
      const row = faces.storage.autopostRules().find((entry) => entry.id === ruleId && entry.organizationId === DEFAULT_ORG)
      if (row === undefined) return false
      await faces.storage.deleteAutopostRule(row.id)
      return true
    },
    run: async (ruleId) => await runAutopostRule(ruleFacesOf(faces), ruleId),
  }
}

/** 新建或更新一条规则（更新保留创建时刻与最近一次运行痕迹）/ creates or updates one rule (an update keeps createdAt and the last-run trace) */
async function upsertAutopostRule(
  storage: PublishingStorage,
  organizationId: string,
  input: AutopostRuleInput,
): Promise<AutopostRuleRow> {
  const existing = input.ruleId === undefined
    ? undefined
    : storage.autopostRules().find((row) => row.id === input.ruleId && row.organizationId === organizationId)
  /** 订阅源地址同样过内网防护（T5 的规则侧照同一标准）/ the feed address passes the same internal-address guard as a webhook (T5's rule side) */
  const verdict = judgeWebhookAddress(input.feedUrl)
  if (!verdict.ok) throw new DomainError('VALIDATION_FAILED', { message: `订阅源地址不可用：${verdict.reason}` })
  if (input.channelIds.length === 0) throw new DomainError('VALIDATION_FAILED', { message: '规则至少要绑定一个渠道' })
  const row: AutopostRuleRow = {
    id: existing?.id ?? newRuleId(),
    organizationId,
    feedUrl: input.feedUrl,
    title: input.title.length === 0 ? '未命名规则' : input.title.slice(0, 120),
    channelIds: [...input.channelIds],
    useNextSlot: input.useNextSlot,
    onlyNew: input.onlyNew,
    addPicture: input.addPicture,
    rewriteWithModel: input.rewriteWithModel,
    active: input.active,
    createdAt: existing?.createdAt ?? new Date().toISOString(),
    ...(existing?.lastRunAt === undefined ? {} : { lastRunAt: existing.lastRunAt }),
    ...(existing?.lastError === undefined ? {} : { lastError: existing.lastError }),
  }
  await storage.putAutopostRule(row)
  return row
}

/** 规则写入入参 / the rule write input */
interface AutopostRuleInput {
  readonly feedUrl: string
  readonly title: string
  readonly channelIds: readonly string[]
  readonly useNextSlot: boolean
  readonly onlyNew: boolean
  readonly addPicture: boolean
  readonly rewriteWithModel: boolean
  readonly active: boolean
  readonly ruleId?: string
}

/** 网关的规则写入入参（body 形状 → 规则入参）/ the gateway's rule input (the body shape → the rule input) */
function ruleInputOfBody(input: Record<string, unknown>): AutopostRuleInput {
  const rawChannels = input['channelIds']
  const channelIds = Array.isArray(rawChannels)
    ? rawChannels.filter((entry): entry is string => typeof entry === 'string' && entry.length > 0)
    : []
  return {
    feedUrl: String(input['feedUrl'] ?? ''),
    title: String(input['title'] ?? ''),
    channelIds,
    useNextSlot: input['useNextSlot'] !== false,
    onlyNew: input['onlyNew'] !== false,
    addPicture: input['addPicture'] === true,
    rewriteWithModel: input['rewriteWithModel'] === true,
    active: input['active'] !== false,
    ...(typeof input['ruleId'] === 'string' ? { ruleId: input['ruleId'] } : {}),
  }
}

/** 协作工具绑定（邀请信走发件箱：失败只记录，不回滚成员关系）/ the workspace tool bindings (the invitation rides the mail outbox: a failure is only recorded, never rolling the membership back) */
function workspaceBindingsOf(faces: PostizFaces, plan: PlanTier): WorkspaceToolBindings {
  const organizationId = DEFAULT_ORG
  const memberFaces = memberFacesOf(faces, plan)
  const commentFaces = commentFacesOf(faces)
  return {
    organizationId,
    members: () => faces.storage.memberships(),
    invite: async (email, role) => await inviteMember(memberFaces, { organizationId, email, role }),
    setMemberState: async (membershipId, state) => await setMemberState(memberFaces, { organizationId, membershipId, state }),
    comments: (postId) => commentsOf(commentFaces, organizationId, postId),
    addComment: async (postId, body, anchor) => {
      const row = await addComment(commentFaces, {
        organizationId, postId, authorUserId: DEFAULT_ORG, body,
        ...(anchor === undefined ? {} : { anchor }),
      })
      return viewOfComment(commentFaces, organizationId, postId, row.id)
    },
    resolveComment: async (commentId, resolved) => {
      const row = await resolveComment(commentFaces, { organizationId, commentId, resolved })
      return viewOfComment(commentFaces, organizationId, row.postId, row.id)
    },
  }
}

/** 成员的依赖面（邀请信走发件箱，失败只记录）/ the member faces (the invitation rides the outbox; a failure is only recorded) */
function memberFacesOf(faces: PostizFaces, plan: PlanTier): MemberFaces {
  const nowUtc = (): string => new Date().toISOString()
  return {
    store: faces.storage,
    planOf: (): PlanTier => plan,
    nowUtc,
    newId: newMembershipId,
    sendInvitation: async (input: { readonly email: string, readonly organizationId: string, readonly role: string, readonly membershipId: string }) => {
      await enqueueMail({
        store: faces.storage,
        enqueue: async () => undefined,
        nowUtc,
        newId: () => `m-invite-${input.membershipId}`,
      }, {
        organizationId: input.organizationId,
        userId: input.email,
        kind: 'digest',
        subject: '组织邀请',
        body: `你被邀请加入组织（角色 ${input.role}）。`,
      })
      return true
    },
  }
}

/** 评论的依赖面（时间与 id）/ the comment faces (clock and ids) */
function commentFacesOf(faces: PostizFaces): CommentFaces {
  return { store: faces.storage, nowUtc: () => new Date().toISOString(), newId: newCommentId }
}

/** 一条评论的当前视图（写完立刻回读，锚点状态与列表一致）/ one comment's current view (read back after the write so the anchor state matches the list) */
function viewOfComment(faces: CommentFaces, organizationId: string, postId: string, commentId: string): CommentView {
  const view = commentsOf(faces, organizationId, postId).find((entry) => entry.id === commentId)
  if (view === undefined) throw new Error('VALIDATION_FAILED: 评论写入后回读失败')
  return view
}

/** 单组织部署的套餐档位（网关视图与配额判定共用）/ the plan tier of a single-tenant deployment (shared by the gateway view and the quota check) */
const DEFAULT_PLAN: PlanTier = 'STANDARD'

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
async function runJob(ctx: Context, faces: PostizFaces, hold: QueueHolder, sides: PeripheralSides, payload: DeliveryPayload): Promise<void> {
  await runDeliveryJob(runnerFacesOf(ctx, faces, hold, sides), payload)
}

/** RunnerFaces 组装 / assembles the RunnerFaces */
function runnerFacesOf(ctx: Context, faces: PostizFaces, hold: QueueHolder, sides: PeripheralSides): RunnerFaces {
  return {
    store: faces.storage,
    adapterOf: (identifier) => faces.registry.adapterOf(identifier),
    notifyPublished: async (root, receipt) => {
      await notifyPublished(ctx.taskCenter, root, receipt)
      await sides.onPublished(root, receipt)
    },
    notifyFailed: async (row, code, message) => {
      await notifyFailed(ctx.taskCenter, row, code, message)
      await sides.onFailed(row, code, message)
    },
    advanceRepeat: async (root) => await advanceRepeatOf(faces, root),
    requeue: async (next) => { await holdQueueOf(hold).enqueue('deliver', next.rootPostId, next) },
    refreshIntegration: (integration) => faces.channelFaces.refreshForRetry(integration),
    nowUtc: () => new Date().toISOString(),
  }
}

/** 队列 effects 类型的本文件别名（一次真实来源）/
 * this file's alias for the queue's effects type (a single truthful source) */
/** 页面的只读读取面（配额与用量由运行时算好再交给页面）/ the pages' read face (the runtime works out the quota and usage before the page sees them) */
function pageStoreOf(faces: PostizFaces, plan: PlanTier): PublishingStorageLite {
  return {
    posts: () => faces.storage.posts(),
    media: () => pageMediaOf(faces),
    channels: () => pageChannelsOf(faces),
    members: () => pageMembersOf(faces),
    quota: () => pageQuotaOf(faces, plan),
  }
}

/** 媒体行的页面投影 / the media rows' page projection */
function pageMediaOf(faces: PostizFaces): readonly MediaRowLite[] {
  return faces.storage.media().map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    fileSize: row.fileSize,
    status: row.status,
    ...(row.processingError === undefined ? {} : { processingError: row.processingError }),
  }))
}

/** 渠道行的页面投影（不含令牌）/ the channel rows' page projection (no token) */
function pageChannelsOf(faces: PostizFaces): readonly ChannelRowLite[] {
  return faces.storage.integrations().map((row) => ({
    id: row.id,
    name: row.customName ?? row.name,
    providerIdentifier: row.providerIdentifier,
    state: row.state,
    ...(row.deletedAt === undefined ? {} : { deletedAt: row.deletedAt }),
  }))
}

/** 成员行的页面投影 / the membership rows' page projection */
function pageMembersOf(faces: PostizFaces): readonly MemberRowLite[] {
  return faces.storage.memberships().map((row) => ({
    membershipId: row.membershipId,
    email: row.email,
    role: row.role,
    state: row.state,
  }))
}

/** 只读配额与用量投影 / the read-only quota and usage projection */
function pageQuotaOf(faces: PostizFaces, plan: PlanTier): QuotaLite {
  const snapshot = quotaSnapshot({ store: faces.storage, planOf: () => plan }, DEFAULT_ORG)
  const assistantQuota = quotaOf(assistantFacesOf(faces, plan), DEFAULT_ORG)
  return {
    plan: snapshot.plan,
    channelLimit: snapshot.limit,
    channelUsed: snapshot.used,
    aiUsed: assistantQuota.used,
    aiLimit: assistantQuota.limit,
  }
}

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
function wireApp(ctx: Context, faces: PostizFaces, hold: QueueHolder, plan: PlanTier): void {
  ctx.effect(() => {
    const done: Array<() => void> = []
    try {
      done.push(ctx.apps.register(APP_DEFINITION, ctx))
      bindPostizRuntime({ tools: fullTools(faces, hold, plan), store: pageStoreOf(faces, plan) })
      const pages = ctx.apps.pages(APP_ID, ctx)
      done.push(pages.register(CalendarPage, CalendarMeta))
      done.push(pages.register(PostPage, PostMeta))
      done.push(pages.register(AnalyticsPage, AnalyticsMeta))
      done.push(pages.register(MediaLibraryPage, MediaMeta))
      done.push(pages.register(SettingsPage, SettingsMeta))
      done.push(pages.register(PreviewPage, PreviewMeta))
      done.push(pages.register(BillingPage, BillingMeta))
      done.push(pages.register(AgentPage, AgentMeta))
    } catch (error: unknown) {
      for (const dispose of done.reverse()) dispose()
      throw error
    }
    return () => undefined
  }, 'postiz:app')
}

/** 工具绑定：读 + 写 + 渠道治理 + 外围触达，全部换全名 / the tool bindings: reads, writes, channel governance and peripheral reach, all renamed to full names */
function fullTools(faces: PostizFaces, hold: QueueHolder, plan: PlanTier): ToolDefinition[] {
  return [
    ...createPostizReadTools(readBindingsOf(faces)),
    ...createPostizWriteTools(writeBindingsOf(faces)),
    ...createPostizChannelTools(channelBindingsOf(faces)),
    ...createPostizPeripheralTools(peripheralBindingsOf(faces, hold)),
    ...createPostizApiKeyTools(apiKeyBindingsOf(faces)),
    ...createPostizMediaTools(mediaBindingsOf(faces, hold)),
    ...createPostizAnalyticsTools(analyticsBindingsOf(faces)),
    ...createPostizAutopostTools(autopostBindingsOf(faces)),
    ...createPostizWorkspaceTools(workspaceBindingsOf(faces, plan)),
    ...createPostizAssistantTools(assistantBindingsOf(faces, plan)),
  ].map(renameToolFull)
}

/** 读工具绑定 / the read tool bindings */
function readBindingsOf(faces: PostizFaces): ReadToolBindings {
  return {
    store: faces.storage,
    registry: faces.registry,
    suggestSlot: (integrationId, organizationId): PromptSlot => slotOf(suggestSlotOf({ store: faces.storage }, integrationId, organizationId)),
  }
}

/** 写工具绑定 / the write tool bindings */
function writeBindingsOf(faces: PostizFaces): WriteToolBindings {
  return {
    submit: (input) => faces.submitBound(input),
    schedule: (request) => faces.scheduleBound(request),
    deletePost: (organizationId, rootPostId) => faces.deleteBound(organizationId, rootPostId),
    providerOf: (integrationId, organizationId) => faces.providerOf(integrationId, organizationId),
  }
}

/** 渠道治理工具绑定 / the channel-governance tool bindings */
function channelBindingsOf(faces: PostizFaces): ChannelToolBindings {
  return {
    organizationId: DEFAULT_ORG,
    beginAuthorization: (providerIdentifier, instanceUrl) => faces.channelFaces.beginAuthorization(DEFAULT_ORG, providerIdentifier, instanceUrl),
    completeAuthorization: (stateToken, code) => faces.channelFaces.completeAuthorization(DEFAULT_ORG, stateToken, code),
    applyAction: (channelId, action) => faces.channelFaces.applyAction(DEFAULT_ORG, channelId, action),
    renew: () => faces.channelFaces.renew(),
    quota: () => faces.channelFaces.quotaOf(DEFAULT_ORG),
  }
}

/** 外围触达工具绑定 / the peripheral-reach tool bindings */
function peripheralBindingsOf(faces: PostizFaces, hold: QueueHolder): PeripheralToolBindings {
  return {
    organizationId: DEFAULT_ORG,
    webhooks: () => faces.storage.webhooks(),
    putWebhook: (row) => faces.storage.putWebhook(row),
    deleteWebhook: (id) => faces.storage.deleteWebhook(id),
    newWebhookId: () => `wh-${randomUUID().slice(0, 12)}`,
    newSecret: () => randomBytes(24).toString('hex'),
    nowUtc: () => new Date().toISOString(),
    preferences: () => faces.storage.mailPreferences(),
    putPreference: (row) => faces.storage.putMailPreference(row),
    outbox: () => faces.storage.mailOutbox(),
    resend: async (outboxId) => await resendMailOf(faces.storage, hold, outboxId),
  }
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
