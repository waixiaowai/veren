/**
 * The gateway calls beyond the calendar: metrics, the media library and the
 * workspace sections the settings page reads and writes.
 *
 * Same envelope rules as `api.ts`: `response.ok` is judged before parsing, and a
 * refusal keeps the gateway's own sentence.
 * 日历之外的网关调用：指标、媒体库，以及设置页读取与写入的协作分区。
 *
 * 信封规则与 `api.ts` 相同：解析前先判 `response.ok`，被拒绝时保留网关自己的句子。
 * @module @veren/postiz-ui/client/api-extra
 */
import type { ApiResult } from './types.ts'
import {
  type AnalyticsAnswer, type MemberView, type MediaView, type WebhookView, type KeyView, type QuotaSnapshot,
} from './types-extra.ts'

/** The gateway's mount point. 网关的挂载前缀。 */
const API_PREFIX = '/postiz/api'

/** The gateway envelope. 网关信封。 */
interface Envelope<T> {
  readonly ok?: boolean
  readonly data?: T
  readonly error?: { readonly code?: string, readonly message?: string }
}

/** One JSON call: judge the envelope and keep a refusal's own sentence. 一次 JSON 调用：判信封，保留拒绝原句。 */
async function requestJson<T>(fetchImpl: typeof fetch, path: string, init?: RequestInit): Promise<ApiResult<T>> {
  try {
    const response = await fetchImpl(`${API_PREFIX}${path}`, init)
    const body = await response.json() as Envelope<T>
    if (!response.ok || body.ok !== true) {
      return { ok: false, error: { code: body.error?.code ?? 'HTTP_' + String(response.status), message: body.error?.message ?? '' } }
    }
    return { ok: true, value: body.data as T }
  } catch (error: unknown) {
    return { ok: false, error: { code: 'NETWORK', message: error instanceof Error ? error.message : String(error) } }
  }
}

/** JSON POST body helper. JSON POST 的体构造。 */
function postJson(body: unknown): RequestInit {
  return { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
}

/** 读一个渠道的指标序列 / reads one channel's metric series */
export async function readAnalytics(fetchImpl: typeof fetch, channelId: string, days: number): Promise<ApiResult<AnalyticsAnswer>> {
  return requestJson<AnalyticsAnswer>(fetchImpl, `/analytics?channelId=${encodeURIComponent(channelId)}&days=${String(days)}`)
}

/** 读媒体库 / reads the media library */
export async function readMedia(fetchImpl: typeof fetch): Promise<ApiResult<readonly MediaView[]>> {
  return requestJson<{ media: readonly MediaView[] }>(fetchImpl, '/media').then((result) =>
    result.ok ? { ok: true, value: result.value.media } : result)
}

/** 入库一个素材（来源指纹去重）/ ingests one asset (deduped by source fingerprint) */
export async function ingestMediaOf(fetchImpl: typeof fetch, input: {
  readonly name: string
  readonly type: 'image' | 'video'
  readonly fileSize: number
  readonly alt?: string
  readonly source?: string
}): Promise<ApiResult<MediaView>> {
  return requestJson<MediaView>(fetchImpl, '/media', postJson(input))
}

/** 软删一个素材 / soft-deletes one asset */
export async function deleteMediaOf(fetchImpl: typeof fetch, mediaId: string): Promise<ApiResult<MediaView>> {
  return requestJson<MediaView>(fetchImpl, '/media-delete', postJson({ mediaId }))
}

/** 读成员 / reads the memberships */
export async function readMembers(fetchImpl: typeof fetch): Promise<ApiResult<readonly MemberView[]>> {
  return requestJson<{ members: readonly MemberView[] }>(fetchImpl, '/members').then((result) =>
    result.ok ? { ok: true, value: result.value.members } : result)
}

/** 邀请成员 / invites a member */
export async function inviteMemberOf(fetchImpl: typeof fetch, email: string, role: 'ADMIN' | 'USER'): Promise<ApiResult<MemberView>> {
  return requestJson<MemberView>(fetchImpl, '/member-invite', postJson({ email, role }))
}

/** 停用或启用成员 / disables or enables a member */
export async function setMemberStateOf(fetchImpl: typeof fetch, membershipId: string, disabled: boolean): Promise<ApiResult<MemberView>> {
  return requestJson<MemberView>(fetchImpl, '/member-state', postJson({ membershipId, disabled }))
}

/** 读接口密钥（只含提示，不含明文）/ reads the API keys (hints only, never plaintext) */
export async function readKeys(fetchImpl: typeof fetch): Promise<ApiResult<readonly KeyView[]>> {
  return requestJson<{ keys: readonly KeyView[] }>(fetchImpl, '/api-keys').then((result) =>
    result.ok ? { ok: true, value: result.value.keys } : result)
}

/** 新建接口密钥（明文只返回这一次）/ mints a key (the plaintext appears once) */
export async function mintKeyOf(fetchImpl: typeof fetch, label: string): Promise<ApiResult<{ readonly key: string, readonly keyId: string }>> {
  return requestJson<{ readonly key: string, readonly keyId: string }>(fetchImpl, '/api-key', postJson({ label }))
}

/** 吊销接口密钥 / revokes one key */
export async function revokeKeyOf(fetchImpl: typeof fetch, keyId: string): Promise<ApiResult<{ readonly keyId: string }>> {
  return requestJson<{ readonly keyId: string }>(fetchImpl, '/api-key-revoke', postJson({ keyId }))
}

/** 读 Webhook 端点 / reads the webhook endpoints */
export async function readWebhooks(fetchImpl: typeof fetch): Promise<ApiResult<readonly WebhookView[]>> {
  return requestJson<{ webhooks: readonly WebhookView[] }>(fetchImpl, '/webhooks').then((result) =>
    result.ok ? { ok: true, value: result.value.webhooks } : result)
}

/** 保存 Webhook 端点（内网地址会被网关拒绝）/ saves a webhook endpoint (an internal address is refused by the gateway) */
export async function setWebhookOf(fetchImpl: typeof fetch, input: {
  readonly url: string
  readonly events: readonly string[]
}): Promise<ApiResult<WebhookView>> {
  return requestJson<WebhookView>(fetchImpl, '/webhook', postJson(input))
}

/** 删除 Webhook 端点 / deletes a webhook endpoint */
export async function deleteWebhookOf(fetchImpl: typeof fetch, webhookId: string): Promise<ApiResult<{ readonly deleted: boolean }>> {
  return requestJson<{ readonly deleted: boolean }>(fetchImpl, '/webhook-delete', postJson({ webhookId }))
}

/** 读发件箱 / reads the mail outbox */
export async function readMailOutbox(fetchImpl: typeof fetch): Promise<ApiResult<readonly { readonly id: string, readonly kind: string, readonly state: string }[]>> {
  return requestJson<{ readonly mails: readonly { readonly id: string, readonly kind: string, readonly state: string }[] }>(fetchImpl, '/mail').then((result) =>
    result.ok ? { ok: true, value: result.value.mails } : result)
}

/** 只读配额快照 / the read-only quota snapshot */
export async function readQuotaSnapshot(fetchImpl: typeof fetch): Promise<ApiResult<QuotaSnapshot>> {
  return requestJson<QuotaSnapshot>(fetchImpl, '/assistant/quota')
}

/** 软删一个内容组（历史保留）/ soft-deletes one content group (history stays) */
export async function deletePostOf(fetchImpl: typeof fetch, rootPostId: string): Promise<ApiResult<{ readonly deleted: number }>> {
  return requestJson<{ readonly deleted: number }>(fetchImpl, '/post-delete', postJson({ rootPostId }))
}
