/**
 * 邮件的作业体（notification 模块的邮件面，SY21/F3/F4）：
 * 发送失败只把发件箱行标 failed 并记原因，业务操作不回滚；重发由 `resendMail` 重新入队。
 * The mail job body (the notification module's mail face, SY21 / F3 / F4): a
 * failed send only marks the outbox row `failed` with its reason — the business
 * operation never rolls back; `resendMail` puts it back on the queue.
 * @module @veren/postiz/notify/mail-handler
 */
import type { PublishingStorage } from '../store/store.ts'
import type { MailOutboxRow } from '../store/rows.ts'

/** 邮件的重试节奏（毫秒）/ the mail retry cadence (ms) */
export const MAIL_RETRY_MS = 30_000
/** 单封邮件的最大尝试次数 / the maximum attempts per message */
export const MAIL_MAX_ATTEMPTS = 3

/** 一封待发送的邮件 / one outgoing message */
export interface MailMessage {
  readonly to: string
  readonly subject: string
  readonly body: string
  readonly kind: MailOutboxRow['kind']
}

/**
 * 邮件传输（真实部署换成 SMTP/HTTP 服务；缺省是本进程的日志面）。
 * 传输失败必须抛出——由作业体记录，绝不吞掉。
 * The mail transport (a real deployment swaps in SMTP or an HTTP service; the
 * default is this process's log face). A transport failure must throw — the job
 * body records it, never swallows it.
 */
export interface MailTransport {
  send(message: MailMessage): Promise<void>
}

/** 默认传输：只把邮件写进本地日志（不假装已送达）/ the default transport: writes the mail to the local log (never pretends it was delivered) */
export function createLogTransport(log: (line: string) => void): MailTransport {
  return { send: (message) => { log(`[postiz] mail queued kind=${message.kind} to=${message.to} subject=${message.subject}`); return Promise.resolve() } }
}

/** 邮件作业载荷（队列里只有一个 id）/ the mail job payload (the queue carries just the id) */
export interface MailPayloadRef {
  readonly outboxId: string
}

/** 邮件作业依赖 / the mail job's faces */
export interface MailFaces {
  readonly store: PublishingStorage
  readonly transport: MailTransport
  /** 收件人地址（按 userId 查；缺省=没有地址，记 failed 而不是静默成功）/ the address by user id (absent = no address: record failed, never a silent success) */
  readonly addressOf: (userId: string) => string | undefined
  readonly nowUtc: () => string
}

/**
 * 跑一次发送：成功即 sent；失败累加尝试，上限内抛回队列重试，到上限即 failed（可重发）。
 * Runs one send: success marks `sent`; a failure grows the attempt count, rethrows
 * within the cap so the queue retries, and marks `failed` (resendable) at the cap.
 */
export async function runMailSend(faces: MailFaces, payload: MailPayloadRef): Promise<void> {
  const row = faces.store.mailOutbox().find((entry) => entry.id === payload.outboxId)
  if (row === undefined) return
  if (row.status === 'sent') return
  const to = faces.addressOf(row.userId)
  if (to === undefined) {
    await settle(faces, row, 'failed', '该用户没有可用的邮件地址')
    return
  }
  try {
    await faces.transport.send({ to, subject: row.subject, body: row.body, kind: row.kind })
    await settle(faces, row, 'sent')
  } catch (error: unknown) {
    const attempts = row.attempts + 1
    const reason = error instanceof Error ? error.message : String(error)
    if (attempts >= MAIL_MAX_ATTEMPTS) {
      await settle(faces, { ...row, attempts }, 'failed', reason)
      return
    }
    await settle(faces, { ...row, attempts }, 'queued', reason)
    throw new Error(`mail ${row.id} attempt ${String(attempts)} failed: ${reason}`)
  }
}

/** 落一行发件箱状态 / lands one outbox state */
async function settle(faces: MailFaces, row: MailOutboxRow, status: MailOutboxRow['status'], lastError?: string): Promise<void> {
  await faces.store.putMail({
    ...row,
    status,
    updatedAt: faces.nowUtc(),
    ...(lastError === undefined ? {} : { lastError: lastError.slice(0, 300) }),
  })
}
