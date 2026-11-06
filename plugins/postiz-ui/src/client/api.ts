/**
 * The gateway calls: one calendar read, the three writes the panel offers, and the
 * envelope handling they share.
 *
 * Reads and writes go over the same origin at `/postiz/api` with no auth header —
 * the page is served by the host that mounts the gateway. `fetch` rejects only for
 * network failures, so a 4xx or 5xx is a *successful* response here: every call
 * judges `response.ok` before it parses the body, and a refusal keeps the
 * gateway's own sentence so the panel can show it verbatim.
 *
 * 网关调用：一次日历读取、面板提供的三种写入，以及它们共用的信封处理。
 *
 * 读写都走同源的 `/postiz/api`，不带鉴权头——页面由挂载网关的宿主提供。`fetch` 只在网络层失败时
 * reject，因此 4xx/5xx 在这里是**成功的响应**：每次调用都先判 `response.ok` 再解析正文，被拒绝时
 * 保留网关自己的句子，让面板原样展示。
 *
 * @module @veren/postiz-ui/client/api
 */

import type {
  ApiFailure, ApiResult, CalendarView, ChannelAction, ChannelState, ComposeRequest, RescheduleRequest, WriteOutcome,
} from './types.ts'

/** The gateway's mount point. 网关的挂载前缀。 */
export const API_PREFIX = '/postiz/api'

/** The `ok` arm's error field, as the gateway writes it. 网关写出的错误字段。 */
interface EnvelopeError {
  /** The gateway's stable error code. 网关的稳定错误码。 */
  readonly code?: string
  /** The gateway's own sentence. 网关自己的句子。 */
  readonly message?: string
}

/** The gateway envelope: one shape for success and failure. 网关信封：成功与失败同形。 */
interface Envelope<T> {
  /** Whether the call succeeded. 调用是否成功。 */
  readonly ok?: boolean
  /** The payload of a successful call. 成功调用的载荷。 */
  readonly data?: T
  /** The reason of a failed call. 失败调用的原因。 */
  readonly error?: EnvelopeError
}

/** What one reschedule answers. 一次改期答复的内容。 */
export interface RescheduleAck {
  /** The moment the row now sits at. 该行现在所在的时刻。 */
  readonly publishAtUtc: string
}

/** What one submit answers. 一次提交答复的内容。 */
export interface SubmitAck {
  /** The content group the submit created or updated. 提交创建或更新的内容组。 */
  readonly group: string
}

/** What one channel action answers. 一次渠道动作答复的内容。 */
export interface ChannelActionAck {
  /** The channel after the action. 动作之后的渠道。 */
  readonly channel: { readonly id: string, readonly state: ChannelState }
}

/**
 * Read the whole calendar view.
 * @param fetchImpl - the fetch implementation, bound once outside the render.
 * @returns the rows, channels, and quota, or the gateway's refusal.
 */
export async function readCalendar(fetchImpl: typeof fetch): Promise<ApiResult<CalendarView>> {
  return requestJson<CalendarView>(fetchImpl, '/calendar')
}

/**
 * Move one content group to another moment.
 * @param fetchImpl - the fetch implementation.
 * @param request - the root post and its new moment.
 * @returns the moment the gateway settled on, or its refusal.
 */
export async function rescheduleContent(fetchImpl: typeof fetch, request: RescheduleRequest): Promise<ApiResult<RescheduleAck>> {
  return requestJson<RescheduleAck>(fetchImpl, '/reschedule', {
    rootPostId: request.rootPostId,
    publishAt: request.publishAt,
    action: 'schedule',
    ...request.republish ? { republish: true } : {},
  })
}

/**
 * Submit one piece of content to the chosen channels.
 * @param fetchImpl - the fetch implementation.
 * @param request - the body, channels, and intent.
 * @returns the created group, or the gateway's refusal.
 */
export async function submitContent(fetchImpl: typeof fetch, request: ComposeRequest): Promise<ApiResult<SubmitAck>> {
  return requestJson<SubmitAck>(fetchImpl, '/submit', {
    content: request.content,
    integrationIds: [...request.integrationIds],
    intent: request.intent,
    publishAt: request.publishAt,
  })
}

/**
 * Apply one governance action to one channel.
 * @param fetchImpl - the fetch implementation.
 * @param channelId - the channel the action targets.
 * @param action - which of the four actions to apply.
 * @returns the channel after the action, or the gateway's refusal.
 */
export async function applyChannelAction(
  fetchImpl: typeof fetch,
  channelId: string,
  action: ChannelAction,
): Promise<ApiResult<ChannelActionAck>> {
  return requestJson<ChannelActionAck>(fetchImpl, '/channel-action', { channelId, action })
}

/**
 * Turn one gateway result into what a dialog renders.
 * @param result - the gateway answer.
 * @returns taken, or the gateway's code and sentence.
 */
export function outcomeOf<T>(result: ApiResult<T>): WriteOutcome {
  return result.ok ? { ok: true } : { ok: false, code: result.error.code, message: result.error.message }
}

/**
 * Issue one request and unwrap the envelope.
 *
 * The status is judged before the body is parsed: a 500 answers an error envelope
 * whose `data` is absent, and a proxy in front of the host may answer HTML at all.
 * @param fetchImpl - the fetch implementation.
 * @param path - the path below {@link API_PREFIX}.
 * @param body - the JSON body for a POST, omitted for a GET.
 * @returns the payload, or the refusal carrying the gateway's own sentence.
 */
async function requestJson<T>(fetchImpl: typeof fetch, path: string, body?: object): Promise<ApiResult<T>> {
  try {
    const response = await fetchImpl(`${API_PREFIX}${path}`, initOf(body))
    const envelope = await response.json().catch(() => undefined) as Envelope<T> | undefined
    if (!response.ok) return { ok: false, error: failureOf(envelope, `HTTP_${String(response.status)}`) }
    if (envelope?.ok === true && envelope.data !== undefined) return { ok: true, value: envelope.data }
    return { ok: false, error: failureOf(envelope, 'NO_PAYLOAD') }
  } catch {
    return { ok: false, error: { code: 'NETWORK', message: '' } }
  }
}

/**
 * Build the request init for one call.
 * @param body - the JSON body for a POST, omitted for a GET.
 * @returns the init handed to `fetch`.
 */
function initOf(body: object | undefined): RequestInit {
  const headers = { accept: 'application/json' }
  if (body === undefined) return { headers }
  return { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body) }
}

/**
 * Read the failure out of an envelope, keeping the gateway's own sentence.
 * @param envelope - the parsed body, or `undefined` when it was not JSON.
 * @param fallbackCode - the code to use when the body carries none.
 * @returns the failure, with an empty message when the body named none.
 */
function failureOf<T>(envelope: Envelope<T> | undefined, fallbackCode: string): ApiFailure {
  const code = envelope?.error?.code
  const message = envelope?.error?.message
  return { code: code === undefined || code === '' ? fallbackCode : code, message: message ?? '' }
}
