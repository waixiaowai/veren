/**
 * 邮件的产生与入队（notification 模块的偏好面，SY21/F3/F4）：
 * 先看用户偏好（关闭=只发站内），再落一条发件箱行并入队；发信失败不回滚业务。
 * Where mail is produced and enqueued (the notification module's preference
 * face, SY21 / F3 / F4): the preference decides first (off means in-site only),
 * then an outbox row lands and enters the queue; a send failure never rolls the
 * business back.
 * @module @veren/postiz/notify/mail
 */
import type { PublishingStorage } from '../store/store.ts'
import type { MailOutboxRow, MailPreferenceRow } from '../store/rows.ts'

/** 一条通知事件的邮件面 / one notification event's mail face */
export interface MailEvent {
  readonly organizationId: string
  readonly userId: string
  readonly kind: MailOutboxRow['kind']
  readonly subject: string
  readonly body: string
}

/** 入队面 / the enqueue face */
export interface MailEnqueueFaces {
  readonly store: PublishingStorage
  readonly enqueue: (outboxId: string) => Promise<void>
  readonly nowUtc: () => string
  readonly newId: () => string
}

/** 入队结果：是否真的排了一封 / the enqueue result: whether a message was really queued */
export interface MailEnqueueResult {
  readonly queued: boolean
  readonly outboxId?: string
}

/** 默认偏好：成功、失败、需重连三类默认开，连续使用提醒默认关（F4 可关成功邮件）/
 * the default preference: success, failure and reconnect are on; the streak reminder is off */
export function defaultPreference(userId: string, nowUtc: string): MailPreferenceRow {
  return { userId, published: true, failed: true, reconnectRequired: true, streak: false, updatedAt: nowUtc }
}

/** 偏好是否允许该事件发邮件 / whether the preference allows mail for this event */
export function allowsMail(preference: MailPreferenceRow | undefined, kind: MailOutboxRow['kind']): boolean {
  if (preference === undefined) return kind === 'published' || kind === 'failed' || kind === 'reconnect_required'
  if (kind === 'published') return preference.published
  if (kind === 'failed') return preference.failed
  if (kind === 'reconnect_required') return preference.reconnectRequired
  return preference.streak
}

/**
 * 按偏好把一封通知邮件排进发件箱。偏好关闭时什么也不写（F4）。
 * Queues one notification mail per the preference; an opted-out event writes
 * nothing at all (F4).
 */
export async function enqueueMail(faces: MailEnqueueFaces, event: MailEvent): Promise<MailEnqueueResult> {
  const preference = faces.store.mailPreferences().find((row) => row.userId === event.userId)
  if (!allowsMail(preference, event.kind)) return { queued: false }
  const outboxId = faces.newId()
  const nowUtc = faces.nowUtc()
  await faces.store.putMail({
    id: outboxId,
    userId: event.userId,
    organizationId: event.organizationId,
    kind: event.kind,
    subject: event.subject.slice(0, 200),
    body: event.body.slice(0, 4000),
    status: 'queued',
    attempts: 0,
    createdAt: nowUtc,
    updatedAt: nowUtc,
  })
  await faces.enqueue(outboxId)
  return { queued: true, outboxId }
}

/**
 * 重发一封失败的邮件：重置为 queued 并重新入队（F3 的"可重发"）。
 * Resends a failed message: reset to `queued` and back on the queue (F3's
 * "resendable").
 */
export async function resendMail(
  faces: MailEnqueueFaces & { readonly store: PublishingStorage },
  outboxId: string,
  nowUtc: string,
): Promise<MailEnqueueResult> {
  const row = faces.store.mailOutbox().find((entry) => entry.id === outboxId)
  if (row === undefined) return { queued: false }
  await faces.store.putMail({ ...row, status: 'queued', lastError: '', updatedAt: nowUtc })
  await faces.enqueue(outboxId)
  return { queued: true, outboxId }
}
