/**
 * 公开接口（api.md §3 的最小子集）：`/api/public/v1` 下按密钥身份受理内容与读取日历。
 * 响应形状照设计稿：`{ statusCode, code, message, details? }`（成功用 0/200 + data）。
 * The public interface (the minimal subset of api.md §3): under `/api/public/v1`,
 * content is accepted and the calendar read by key identity. The answer shape
 * follows the design: `{ statusCode, code, message, details? }` (success answers
 * 200 with `data`).
 * @module @veren/postiz/api/public
 */
import type { PublishingStorage } from '../store/store.ts'
import type { ApiKeyRow } from '../store/rows.ts'
import { authenticate, touchApiKey } from './keys.ts'
import { RateLimiter } from './ratelimit.ts'
import type { RateVerdict } from './ratelimit.ts'
import { calendarViewOf } from '../http/calendar-view.ts'
import type { PlanTier } from '../billing/quota.ts'
import type { SubmitInput } from '../domain/inputs.ts'
import { DomainError } from '../domain/errors.ts'

/** 公开接口的应答 / the public interface's answer */
export interface PublicResponse {
  readonly status: number
  readonly body: Record<string, unknown>
  readonly headers?: Readonly<Record<string, string>>
}

/** 公开接口依赖 / the public interface's faces */
export interface PublicFaces {
  readonly store: PublishingStorage
  readonly organizationId: string
  readonly plan: PlanTier
  readonly submit: (input: SubmitInput) => Promise<{ group: string, rootPostIds: readonly string[], state: string, workflowStarted: boolean, publishAtUtc: string }>
  readonly limiter: RateLimiter
  readonly nowUtc: () => string
}

/** 一次公开调用 / one public call */
export interface PublicRequest {
  readonly method: 'GET' | 'POST'
  /** 相对 `/api/public/v1` 的路径 / the path relative to `/api/public/v1` */
  readonly path: string
  readonly authorization: string | undefined
  readonly body?: unknown
}

/**
 * 处理一次公开调用：先认证（401），再限流（429 + Retry-After），最后分发。
 * Serves one public call: authenticate (401), then rate-limit (429 with
 * Retry-After), then dispatch.
 */
export async function handlePublic(faces: PublicFaces, request: PublicRequest): Promise<PublicResponse> {
  const auth = authenticate(faces.store, request.authorization)
  if (!auth.ok) return failure(401, auth.code, messageOf(auth.code))
  const verdict = faces.limiter.hit(auth.row)
  if (!verdict.allowed) return tooMany(verdict, auth.row)
  await touchApiKey(faces.store, auth.row, faces.nowUtc())
  try {
    return await dispatch(faces, auth.row, request)
  } catch (error: unknown) {
    if (error instanceof DomainError) return failure(statusOf(error.code), error.code, error.message)
    return failure(500, 'INTERNAL_ERROR', error instanceof Error ? error.message : String(error))
  }
}

/** 分发（成功一律 200 + data）/ the dispatch (every success answers 200 plus data) */
async function dispatch(faces: PublicFaces, key: ApiKeyRow, request: PublicRequest): Promise<PublicResponse> {
  const path = request.path === '' ? '/' : request.path
  if (request.method === 'GET' && path === '/me') return ok(meOf(key, faces))
  if (request.method === 'GET' && path === '/channels') return ok({ channels: calendarViewOf(faces.store, faces.organizationId, faces.plan).channels })
  if (request.method === 'GET' && path === '/posts') return ok({ posts: calendarViewOf(faces.store, faces.organizationId, faces.plan).rows })
  if (request.method === 'POST' && path === '/posts') return ok(await faces.submit(submitInputOf(faces, request.body)))
  return failure(404, 'NOT_FOUND', `没有这条公开接口：${request.method} ${path}`)
}

/** 密钥主体信息（身份与配额）/ the key's principal (identity and quota) */
function meOf(key: ApiKeyRow, faces: PublicFaces): Record<string, unknown> {
  return {
    key: { id: key.id, hint: key.hint, label: key.label, limitPerMinute: key.limitPerMinute },
    organization: { id: faces.organizationId, plan: faces.plan },
    rate: { windowSeconds: 60, used: faces.limiter.used(key), limit: key.limitPerMinute },
  }
}

/** 提交入参 → 领域形状（与网关同法，intent 未知一律降级 draft）/ the submit input → the domain shape (same rule as the gateway: an unknown intent degrades to draft) */
function submitInputOf(faces: PublicFaces, body: unknown): SubmitInput {
  const input = objectOf(body)
  const integrationIds = arrayOf(input['integrationIds'])
  return {
    organizationId: faces.organizationId,
    intent: intentOf(input['type'] ?? input['intent']),
    publishAt: typeof input['date'] === 'string' ? input['date'] : faces.nowUtc(),
    group: typeof input['group'] === 'string' && input['group'].length > 0 ? input['group'] : undefined,
    shortLinks: input['shortLink'] === true,
    republish: input['republish'] === true,
    ...(typeof input['intervalInDays'] === 'number' ? { intervalInDays: input['intervalInDays'] } : {}),
    creationMethod: 'API',
    channels: integrationIds.map((integrationId) => ({
      integrationId,
      settings: { __type: providerOf(faces, integrationId) },
      items: [{ content: typeof input['content'] === 'string' ? input['content'] : '', delayMinutes: 0, media: mediaRefsOf(input['media']) }],
    })),
  }
}

/** 媒体引用 / media references */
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

/** 意图闭集（设计稿的 type 字段）/ the intent closed set (the design's type field) */
function intentOf(value: unknown): SubmitInput['intent'] {
  return value === 'schedule' || value === 'now' || value === 'update' ? value : 'draft'
}

/** 渠道的 provider / the channel's provider */
function providerOf(faces: PublicFaces, integrationId: string): string {
  return faces.store.integrations().find((row) => row.id === integrationId && row.organizationId === faces.organizationId)?.providerIdentifier ?? 'mock'
}

/** 成功应答 / a success answer */
function ok(data: unknown): PublicResponse {
  return { status: 200, body: { statusCode: 200, code: 'OK', message: 'ok', data } }
}

/** 失败应答 / a failure answer */
function failure(status: number, code: string, message: string): PublicResponse {
  return { status, body: { statusCode: status, code, message } }
}

/** 超限：429 + Retry-After 头（设计稿 SY18 的判据）/ over the cap: 429 plus the Retry-After header (SY18's criterion) */
function tooMany(verdict: RateVerdict, key: ApiKeyRow): PublicResponse {
  return {
    status: 429,
    headers: { 'retry-after': String(verdict.retryAfterSeconds) },
    body: {
      statusCode: 429,
      code: 'RATE_LIMITED',
      message: `接口调用超过每分钟上限（${String(key.limitPerMinute)} 次），请在 ${String(verdict.retryAfterSeconds)} 秒后重试`,
      details: { limitPerMinute: key.limitPerMinute, retryAfterSeconds: verdict.retryAfterSeconds },
    },
  }
}

/** 码 → HTTP 状态 / code → HTTP status */
function statusOf(code: string): number {
  if (code === 'QUOTA_EXCEEDED') return 402
  if (code === 'ALREADY_PUBLISHED' || code === 'CHANNEL_DISABLED' || code === 'RECONNECT_REQUIRED') return 403
  if (code === 'CHANNEL_NOT_FOUND' || code === 'POST_NOT_FOUND') return 404
  if (code === 'OAUTH_STATE_INVALID') return 400
  return 422
}

/** 认证失败的用户可读句 / the authentication failure's user-facing sentence */
function messageOf(code: string): string {
  if (code === 'API_KEY_MISSING') return '缺少 Authorization 头（Bearer pos_…）'
  if (code === 'API_KEY_REVOKED') return '该接口密钥已停用，请重新签发'
  return '接口密钥无效'
}

/** 体 → 对象 / body → object */
function objectOf(body: unknown): Record<string, unknown> {
  return typeof body === 'object' && body !== null ? body as Record<string, unknown> : {}
}

/** 字符串数组 / a string array */
function arrayOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string' && entry.length > 0) : []
}
