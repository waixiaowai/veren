/**
 * 通知触达（notification 模块的站内面）：发布成功与失败各发一条任务到
 * 宿主任务中心，target 指向该内容的详情页；失败任务带重连/重排行动指引。
 * The in-site notification face: one task per publish success or failure goes
 * to the host task center, targeting that content's detail page; failure
 * tasks carry the reconnect/reschedule guidance.
 * @module @veren/postiz/notify/notify
 */
import type { TaskCenterContract, TaskKind, TaskRecord } from '@veren/task-center'
import type { PostRow } from '../store/rows.ts'
import { CALENDAR_URL, DETAIL_PAGE_URL } from '../pages-urls.ts'

/** detail 页目标（收件人一键直达）/ the detail-page target (a one-click jump for the recipient) */
export function detailTarget(postId: string): TaskRecord['target'] {
  return {
    url: DETAIL_PAGE_URL(postId) as TaskRecord['target']['url'],
    appId: APP_ID_VALUE,
    page: 'post',
    params: { postId },
  }
}

/** 应用 id 的本地常量（避免 index.ts 与本模块互相依赖）/ the local APP_ID constant (avoids an index.ts ↔ module cycle) */
const APP_ID_VALUE = 'postiz'

/**
 * 发布成功通知：标题指明渠道与正文预览；幂等键防通知重复轰炸。
 * The publish-success notification: the title names the channel and the
 * content preview; the idempotency key keeps repeated events from flooding.
 */
export function notifyPublished(
  taskCenter: Pick<TaskCenterContract, 'send'>,
  row: PostRow,
  receipt: { platformPostId: string; releaseUrl: string },
): Promise<unknown> {
  return taskCenter.send({
    kind: 'postiz/publish' as TaskRecord['kind'],
    title: `已发布：${row.providerIdentifier} · ${previewOf(row)}`,
    body: `平台标识 ${receipt.platformPostId}，链接 ${receipt.releaseUrl}`,
    target: detailTarget(row.id),
    idempotencyKey: `postiz/published/${row.id}`,
  }) as unknown as Promise<TaskRecord>
}

/**
 * 失败通知：文案直接给出下一步（重连/重排/先核对），不引导盲重发。
 * The failure notification: the copy states the next step (reconnect /
 * reschedule / verify first), never a blind resend.
 */
export function notifyFailed(
  taskCenter: Pick<TaskCenterContract, 'send'>,
  row: PostRow,
  code: string,
  message: string,
): Promise<unknown> {
  return taskCenter.send({
    kind: 'postiz/publish-failure' as TaskRecord['kind'],
    title: `发布失败：${row.providerIdentifier} · ${previewOf(row)}`,
    body: messageNextStep(code, message),
    target: detailTarget(row.id),
    idempotencyKey: `postiz/failed/${row.id}/${code}`,
  }) as unknown as Promise<TaskRecord>
}

/** 正文预览 / the content preview */
function previewOf(row: PostRow): string {
  return row.content.length === 0 ? '(纯媒体内容)' : row.content.slice(0, 40)
}

/**
 * 需重连通知（SY7/C4）：令牌续期被拒或授权被撤回时，在发布时刻之前告知作者。
 * 目标页是渠道治理入口（日历页），不指向某条内容。
 * The reconnect notice (SY7 / C4): when a renewal is refused or the grant was
 * revoked, tell the author before a publish moment arrives. The target is the
 * channel-governance entry (the calendar page), not one post.
 */
export function notifyReconnectRequired(
  taskCenter: Pick<TaskCenterContract, 'send'>,
  channel: ReconnectSubject,
  reason: string,
): Promise<unknown> {
  return taskCenter.send({
    kind: 'postiz/channel-reconnect' as TaskRecord['kind'],
    title: `渠道需重连：${channel.providerIdentifier}${channel.name === undefined ? '' : ` · ${channel.name}`}`,
    body: `渠道授权已失效（${reason}），请重新连接该渠道；未重连前该渠道不参与投递。`,
    target: calendarTarget(),
    idempotencyKey: `postiz/reconnect/${channel.id}/${reason}`,
  }) as unknown as Promise<TaskRecord>
}

/** 需重连通知的主体（渠道行或内容行都可满足）/ the reconnect subject (a channel row or a post row both fit) */
export interface ReconnectSubject {
  readonly id: string
  readonly providerIdentifier: string
  readonly name?: string
}

/** 日历页目标（渠道治理入口）/ the calendar-page target (the channel-governance entry) */
function calendarTarget(): TaskRecord['target'] {
  return {
    url: CALENDAR_URL as TaskRecord['target']['url'],
    appId: APP_ID_VALUE,
    page: 'calendar',
    params: {},
  }
}

/** 依码给出下一步指引（与 errors.md 的文案规则一致）/ derives the next-step guidance by code (errors.md's copy rules) */
function messageNextStep(code: string, message: string): string {
  if (code === 'RECONNECT_REQUIRED') return `${message}（下一步：重新连接该渠道后重新排期）`
  if (code === 'CHANNEL_DISABLED') return `${message}（下一步：启用渠道后重新排期）`
  if (code === 'PENDING_UNRESOLVED' || code === 'UNCONFIRMED_OUTCOME') return `${message}（下一步：先到平台核对，再决定是否重发）`
  return message
}
