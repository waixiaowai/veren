/**
 * The gateway's data vocabulary, mirroring `@veren/postiz`'s HTTP face.
 *
 * These are the browser's own copies of the wire types, not imports from the Host
 * package: a Client plugin must not import another plugin's runtime values, and
 * `@veren/postiz`'s entry is a Node module. Field names and the four post states
 * therefore come from the host's `http/calendar-view.ts` and are pinned here, so a
 * drift shows up as a compile error in this package instead of a blank row.
 *
 * 网关的数据词汇表，镜像 `@veren/postiz` 的 HTTP 面。
 *
 * 这些类型是浏览器自己的线格式副本，而不是从宿主包导入的：客户端插件不能导入另一个插件的运行时
 * 值，而 `@veren/postiz` 的入口是 Node 模块。字段名与四个发布状态因此取自宿主的
 * `http/calendar-view.ts` 并在此钉住，漂移会在本包表现为编译错误，而不是一行空白。
 *
 * @module @veren/postiz-ui/client/types
 */

/** The four states one content row can be in. 一条内容行可能的四个状态。 */
export type PostState = 'DRAFT' | 'QUEUE' | 'PUBLISHED' | 'ERROR'

/** The states one channel integration can be in. 一个渠道集成可能处于的状态。 */
export type ChannelState = 'ACTIVE' | 'REFRESH_NEEDED' | 'DISABLED' | 'IN_BETWEEN_STEPS' | 'DELETED'

/** The four channel actions the gateway accepts. 网关接受的四个渠道动作。 */
export type ChannelAction = 'disable' | 'enable' | 'disconnect' | 'reconnect'

/** The intents one submit can carry. 一次提交可以携带的意图。 */
export type SubmitIntent = 'draft' | 'schedule' | 'now' | 'update'

/** One calendar row as the gateway answers it. 网关答复的一条日历行。 */
export interface CalendarRow {
  readonly id: string
  readonly groupId: string
  readonly channelId: string
  readonly provider: string
  readonly state: PostState
  readonly publishAtUtc: string
  readonly content: string
  readonly releaseUrl?: string
  readonly error?: string
  readonly intervalInDays?: number
  readonly inFlight: boolean
}

/** One channel as the gateway answers it (no token ever appears here). 网关答复的一个渠道（其中永不含令牌）。 */
export interface ChannelView {
  readonly id: string
  readonly provider: string
  readonly name: string
  readonly state: ChannelState
  readonly postingTimes: readonly number[]
}

/** The plan's channel quota. 本档的渠道配额。 */
export interface QuotaView {
  readonly plan: string
  readonly limit: number
  readonly used: number
}

/** The whole calendar read. 整份日历读取结果。 */
export interface CalendarView {
  readonly rows: readonly CalendarRow[]
  readonly channels: readonly ChannelView[]
  readonly quota: QuotaView
}

/** What one reschedule submits. 一次改期提交的内容。 */
export interface RescheduleRequest {
  readonly rootPostId: string
  readonly publishAt: string
  readonly republish: boolean
}

/** What one new content submits. 一次新建内容提交的内容。 */
export interface ComposeRequest {
  readonly content: string
  readonly integrationIds: readonly string[]
  readonly intent: SubmitIntent
  readonly publishAt: string
}

/** The gateway's failure, as the envelope carries it. 网关的失败，信封所携带的形态。 */
export interface ApiFailure {
  /** Stable gateway code, shown next to the message. 稳定的网关错误码，显示在消息旁。 */
  readonly code: string
  /** The gateway's own sentence; empty when the transport failed. 网关自己的句子；传输层失败时为空。 */
  readonly message: string
}

/** The result of one gateway call. 一次网关调用的结果。 */
export type ApiResult<T> =
  | { readonly ok: true, readonly value: T }
  | { readonly ok: false, readonly error: ApiFailure }

/**
 * What one write answered: taken, or the gateway's own refusal sentence.
 * 一次写入的答复：已生效，或网关自己的拒绝句子。
 */
export type WriteOutcome =
  | { readonly ok: true }
  | { readonly ok: false, readonly code: string, readonly message: string }
