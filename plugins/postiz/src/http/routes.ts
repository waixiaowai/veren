/**
 * 网关路由表（`/postiz/api` 前缀）：日历读取、改期、渠道动作、提交。
 * 每个处理器只做三件事——解析输入、调用领域面、包信封；业务规则都在领域层。
 * The gateway route table (`/postiz/api` prefix): calendar read, reschedule,
 * channel action and submit. Each handler does exactly three things — parse the
 * input, call the domain face, wrap the envelope; every business rule lives in
 * the domain layer.
 * @module @veren/postiz/http/routes
 */
import type { PlanTier } from '../billing/quota.ts'
import type { IntegrationRow } from '../store/rows.ts'
import type { PublishingStorage } from '../store/store.ts'
import type { ChannelAction } from '../channel/governance.ts'
import type { ScheduleRequest, SubmitInput } from '../domain/inputs.ts'
import type { ChannelView, CalendarView } from './calendar-view.ts'
import { calendarViewOf } from './calendar-view.ts'
import { fail, ok, type GatewayResponse } from './envelope.ts'
import { publicChannelOf } from '../channel/view.ts'
import type { ChannelPublicView } from '../channel/view.ts'

/** 网关依赖的领域面（HTTP 层不做业务）/ the domain faces the gateway needs (the HTTP layer holds no business) */
export interface GatewayFaces {
  readonly store: PublishingStorage
  readonly organizationId: string
  readonly plan: PlanTier
  readonly submit: (input: SubmitInput) => Promise<{ group: string, rootPostIds: readonly string[], state: string, workflowStarted: boolean, publishAtUtc: string }>
  readonly schedule: (request: ScheduleRequest) => Promise<{ publishAtUtc: string, state: string, workflowId: string, workflowStarted: boolean }>
  readonly applyAction: (channelId: string, action: ChannelAction) => Promise<IntegrationRow>
  /** 本组织的 Webhook 端点（对外投影，密钥只给前 4 位）/ the org's webhook endpoints (outward projection; the secret shows 4 chars) */
  readonly webhooks: () => ReadonlyArray<Record<string, unknown>>
  /** 新建或更新一个 Webhook 端点 / creates or updates one webhook endpoint */
  readonly setWebhook: (input: { readonly url: string, readonly events: readonly string[], readonly webhookId?: string, readonly enabled?: boolean }) => Promise<{ readonly id: string }>
  /** 删除一个 Webhook 端点 / deletes one webhook endpoint */
  readonly deleteWebhook: (webhookId: string) => Promise<{ readonly deleted: boolean }>
  /** 签发一把接口密钥（明文只在这次返回）/ mints one API key (the plaintext is returned only here) */
  readonly mintApiKey: (input: { readonly label: string, readonly limitPerMinute?: number }) => Promise<Record<string, unknown>>
  /** 本组织的接口密钥（只有提示）/ the org's API keys (hints only) */
  readonly apiKeys: () => ReadonlyArray<Record<string, unknown>>
  /** 注销一把接口密钥 / revokes one API key */
  readonly revokeApiKey: (keyId: string) => Promise<Record<string, unknown>>
  /** 媒体素材列表 / the media asset list */
  readonly mediaList: () => ReadonlyArray<Record<string, unknown>>
  /** 入库一个媒体素材 / ingests one media asset */
  readonly mediaIngest: (input: { readonly name: string, readonly type: 'image' | 'video', readonly fileSize?: number, readonly alt?: string, readonly source?: string }) => Promise<Record<string, unknown>>
  /** 软删一个媒体素材 / soft-deletes one media asset */
  readonly mediaDelete: (mediaId: string) => Promise<Record<string, unknown>>
  /** 邮件发件箱（最近的在前）/ the mail outbox (newest first) */
  readonly mailOutbox: () => ReadonlyArray<Record<string, unknown>>
  /** 接入一条渠道（两步授权的"浏览器面"合并为一次提交；自建实例地址随行带入）/ connects a channel (the two-step authorization folded into one browser call; the custom instance url rides along) */
  readonly connectChannel: (providerIdentifier: string, code: string, instanceUrl?: string) => Promise<{ integration: IntegrationRow, updated: boolean }>
}

/** 请求上下文 / the request context */
export interface GatewayRequest {
  readonly method: 'GET' | 'POST'
  /** 相对前缀的路径（如 `/calendar`，`/` 表示前缀根）/ the path relative to the prefix */
  readonly path: string
  /** 已解析的 JSON 体（GET 为 undefined）/ the parsed JSON body (undefined for GET) */
  readonly body?: unknown
}

/** 路由处理（可测的纯入口）/ the route dispatch (a testable pure entry) */
export async function handleGateway(faces: GatewayFaces, request: GatewayRequest): Promise<GatewayResponse> {
  try {
    return await dispatch(faces, request)
  } catch (error: unknown) {
    return fail(error)
  }
}

/** 分发 / dispatch */
async function dispatch(faces: GatewayFaces, request: GatewayRequest): Promise<GatewayResponse> {
  const path = normalizePath(request.path)
  if (path === '/calendar' && request.method === 'GET') return ok(calendarOf(faces))
  if (path === '/channels' && request.method === 'GET') return ok({ channels: channelsOf(faces) })
  if (path === '/submit' && request.method === 'POST') return ok(await faces.submit(submitInputOf(faces, request.body)))
  if (path === '/reschedule' && request.method === 'POST') return ok(await faces.schedule(scheduleInputOf(faces, request.body)))
  if (path === '/channel-action' && request.method === 'POST') return ok(await channelActionOf(faces, request.body))
  if (path === '/channel-connect' && request.method === 'POST') return ok(await channelConnectOf(faces, request.body))
  if (path === '/webhooks' && request.method === 'GET') return ok({ webhooks: faces.webhooks() })
  if (path === '/webhook' && request.method === 'POST') return ok(await setWebhookOf(faces, request.body))
  if (path === '/webhook-delete' && request.method === 'POST') return ok(await deleteWebhookOf(faces, request.body))
  if (path === '/mail' && request.method === 'GET') return ok({ mails: faces.mailOutbox() })
  if (path === '/media' && request.method === 'GET') return ok({ media: faces.mediaList() })
  if (path === '/media' && request.method === 'POST') return ok(await faces.mediaIngest(mediaInputOf(request.body)))
  if (path === '/media-delete' && request.method === 'POST') return ok(await faces.mediaDelete(requiredString(objectOf(request.body)['mediaId'])))
  if (path === '/api-key' && request.method === 'POST') return ok(await faces.mintApiKey(apiKeyInputOf(request.body)))
  if (path === '/api-keys' && request.method === 'GET') return ok({ keys: faces.apiKeys() })
  if (path === '/api-key-revoke' && request.method === 'POST') return ok(await faces.revokeApiKey(requiredString(objectOf(request.body)['keyId'])))
  return { status: 404, body: { ok: false, error: { code: 'NOT_FOUND', message: `没有这条网关路由：${request.method} ${path}` } } }
}

/** 路径归一（去尾斜杠，根路径视作空）/ path normalization (drops a trailing slash; the root becomes empty) */
function normalizePath(path: string): string {
  const trimmed = path.trim()
  if (trimmed === '' || trimmed === '/') return '/'
  return trimmed.replace(/\/$/, '')
}

/** 日历视图 / the calendar view */
function calendarOf(faces: GatewayFaces): CalendarView {
  return calendarViewOf(faces.store, faces.organizationId, faces.plan)
}

/** 渠道列表 / the channel list */
function channelsOf(faces: GatewayFaces): ChannelView[] {
  return faces.store.integrations()
    .filter((row) => row.organizationId === faces.organizationId && row.deletedAt === undefined)
    .map((row) => ({ id: row.id, provider: row.providerIdentifier, name: row.name, state: row.state, postingTimes: row.postingTimes }))
}

/** 提交入参（HTTP 形状 → 领域形状）/ the submit input (HTTP shape → domain shape) */
function submitInputOf(faces: GatewayFaces, body: unknown): SubmitInput {
  const input = objectOf(body)
  const integrationIds = arrayOf(input['integrationIds'])
  return {
    organizationId: faces.organizationId,
    intent: asIntent(input['intent']),
    publishAt: stringOf(input['publishAt'], new Date().toISOString()),
    group: optionalString(input['group']),
    shortLinks: false,
    republish: input['republish'] === true,
    ...(typeof input['intervalInDays'] === 'number' ? { intervalInDays: input['intervalInDays'] } : {}),
    creationMethod: 'WEB',
    channels: integrationIds.map((integrationId) => ({
      integrationId,
      settings: { __type: providerOf(faces, integrationId) },
      items: [{
        content: stringOf(input['content'], ''),
        delayMinutes: 0,
        media: mediaRefsOf(input['media']),
      }],
    })),
  }
}

/** 媒体引用（`[{path, alt?}]`；坏条目直接忽略，交由复核链判定）/ media references (`[{path, alt?}]`; a malformed entry is dropped and judged by the review chain) */
function mediaRefsOf(value: unknown): Array<{ path: string, alt?: string }> {
  if (!Array.isArray(value)) return []
  return value
    .map((entry) => (typeof entry === 'object' && entry !== null ? entry as Record<string, unknown> : undefined))
    .filter((entry): entry is Record<string, unknown> => entry !== undefined && typeof entry['path'] === 'string')
    .map((entry) => ({
      path: String(entry['path']),
      ...(typeof entry['alt'] === 'string' ? { alt: entry['alt'] } : {}),
    }))
}

/** 提交意图的闭集校验 / the submit intent's closed-set check */
function asIntent(value: unknown): SubmitInput['intent'] {
  if (value === 'draft' || value === 'schedule' || value === 'now' || value === 'update') return value
  return 'draft'
}

/** 改期入参 / the reschedule input */
function scheduleInputOf(faces: GatewayFaces, body: unknown): ScheduleRequest {
  const input = objectOf(body)
  return {
    organizationId: faces.organizationId,
    rootPostId: requiredString(input['rootPostId']),
    publishAt: requiredString(input['publishAt']),
    ...(input['action'] === 'schedule' ? { action: 'schedule' as const } : { action: 'update' as const }),
    ...(input['republish'] === true ? { republish: true } : {}),
  }
}

/** 渠道动作入参 / the channel-action input */
async function channelActionOf(faces: GatewayFaces, body: unknown): Promise<{ channel: ChannelPublicView }> {
  const input = objectOf(body)
  const action = input['action']
  if (action !== 'disable' && action !== 'enable' && action !== 'disconnect' && action !== 'reconnect') {
    throw new Error('CHANNEL_ACTION_INVALID: action 必须是 disable|enable|disconnect|reconnect')
  }
  const row = await faces.applyAction(requiredString(input['channelId']), action)
  return { channel: publicChannelOf(row) }
}

/**
 * 渠道接入入参：`providerIdentifier` + 平台回调的 `code`（浏览器侧把两步授权
 * 折叠成一次提交；状态一次性与配额仍在领域层把关）。
 * The channel-connect input: `providerIdentifier` plus the platform's `code`
 * (the browser folds the two-step authorization into one call; the one-time
 * state and the quota are still enforced in the domain layer).
 */
async function channelConnectOf(faces: GatewayFaces, body: unknown): Promise<{ channel: ChannelPublicView, updated: boolean }> {
  const input = objectOf(body)
  const result = await faces.connectChannel(
    requiredString(input['providerIdentifier']),
    requiredString(input['code']),
    optionalString(input['instanceUrl']),
  )
  return { channel: publicChannelOf(result.integration), updated: result.updated }
}

/** 媒体入库入参 / the media ingest input */
function mediaInputOf(body: unknown): { readonly name: string, readonly type: 'image' | 'video', readonly fileSize?: number, readonly alt?: string, readonly source?: string } {
  const input = objectOf(body)
  return {
    name: requiredString(input['name']),
    type: input['type'] === 'video' ? 'video' : 'image',
    ...(typeof input['fileSize'] === 'number' ? { fileSize: input['fileSize'] } : {}),
    ...(typeof input['alt'] === 'string' ? { alt: input['alt'] } : {}),
    ...(typeof input['source'] === 'string' ? { source: input['source'] } : {}),
  }
}

/** 接口密钥入参 / the API-key input */
function apiKeyInputOf(body: unknown): { readonly label: string, readonly limitPerMinute?: number } {
  const input = objectOf(body)
  const label = typeof input['label'] === 'string' && input['label'].length > 0 ? input['label'] : '未命名'
  return { label, ...(typeof input['limitPerMinute'] === 'number' ? { limitPerMinute: input['limitPerMinute'] } : {}) }
}

/** Webhook 端点入参 / the webhook endpoint input */
async function setWebhookOf(faces: GatewayFaces, body: unknown): Promise<{ id: string }> {
  const input = objectOf(body)
  const events = arrayOf(input['events'])
  if (events.length === 0) throw new Error('VALIDATION_FAILED: events 不能为空')
  return await faces.setWebhook({
    url: requiredString(input['url']),
    events,
    ...(typeof input['webhookId'] === 'string' ? { webhookId: input['webhookId'] } : {}),
    ...(input['enabled'] === true ? { enabled: true } : input['enabled'] === false ? { enabled: false } : {}),
  })
}

/** Webhook 删除入参 / the webhook deletion input */
async function deleteWebhookOf(faces: GatewayFaces, body: unknown): Promise<{ deleted: boolean }> {
  return await faces.deleteWebhook(requiredString(objectOf(body)['webhookId']))
}

/** 渠道的 provider（设置判别字段）/ the channel's provider (the settings discriminator) */
function providerOf(faces: GatewayFaces, integrationId: string): string {
  return faces.store.integrations().find((row) => row.id === integrationId && row.organizationId === faces.organizationId)?.providerIdentifier ?? 'mock'
}

/** 体 → 对象 / body → object */
function objectOf(body: unknown): Record<string, unknown> {
  return typeof body === 'object' && body !== null ? body as Record<string, unknown> : {}
}

/** 必填字符串 / a required string */
function requiredString(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0) throw new Error('VALIDATION_FAILED: 缺少必填字符串字段')
  return value
}

/** 带缺省的字符串 / a string with a default */
function stringOf(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback
}

/** 可选字符串 / an optional string */
function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

/** 字符串数组 / a string array */
function arrayOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string' && entry.length > 0) : []
}
