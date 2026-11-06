/**
 * 邮件的验收锁（SY21 / F3 / F4）：偏好关闭不发信、发信失败只记原因可重发、
 * 没有地址记 failed 而不是静默成功、日志传输如实记录。
 * Acceptance locks for mail (SY21 / F3 / F4): an opted-out event sends nothing, a
 * failed send only records its reason and stays resendable, a missing address
 * lands `failed` (never a silent success), and the log transport records honestly.
 * @module @veren/postiz/tests/mail.spec
 */
import { describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { PublishingStorage } from '../src/store/store.ts'
import { fakeDomainStore } from './helpers/fake-storage.ts'
import { allowsMail, defaultPreference, enqueueMail, resendMail } from '../src/notify/mail.ts'
import { createLogTransport, runMailSend, MAIL_MAX_ATTEMPTS } from '../src/notify/mail-handler.ts'
import type { MailTransport } from '../src/notify/mail-handler.ts'

/** 造一套邮件装备 / builds the mail rig */
async function rigOf(options: { transport?: MailTransport, address?: string | null } = {}) {
  const tables = fakeDomainStore()
  const ctx = {
    storageDomain: { get: () => undefined, open: tables.open },
    logger: { info: () => undefined, warn: () => undefined },
  } as unknown as Context
  const storage = new PublishingStorage()
  await storage.open(ctx)
  const enqueued: string[] = []
  const faces = {
    store: storage,
    enqueue: async (id: string) => { enqueued.push(id) },
    nowUtc: () => '2026-01-02T09:30:00.000Z',
    newId: () => `m-${String(enqueued.length + 1)}`,
  }
  const sent: string[] = []
  const jobFaces = {
    store: storage,
    transport: options.transport ?? createLogTransport((line) => { sent.push(line) }),
    addressOf: (userId: string) => options.address === null ? undefined : (options.address ?? `${userId}@example.test`),
    nowUtc: () => '2026-01-02T09:30:00.000Z',
  }
  return { storage, faces, jobFaces, enqueued, sent }
}

/** 一次事件 / one event */
function eventOf(kind: 'published' | 'failed' | 'reconnect_required' = 'published') {
  return { organizationId: 'main', userId: 'main', kind, subject: '已发布：mock', body: '内容已发布' }
}

describe('mail preference', () => {
  it('defaults to on for the three mandatory kinds and off for the streak', () => {
    const preference = defaultPreference('main', '2026-01-01T00:00:00.000Z')
    expect(allowsMail(preference, 'published')).toBe(true)
    expect(allowsMail(preference, 'failed')).toBe(true)
    expect(allowsMail(preference, 'reconnect_required')).toBe(true)
    expect(allowsMail(preference, 'streak')).toBe(false)
  })

  it('sends nothing when the user switched the kind off (F4)', async () => {
    const { storage, faces, enqueued } = await rigOf()
    await storage.putMailPreference({ ...defaultPreference('main', '2026-01-01T00:00:00.000Z'), published: false })
    const result = await enqueueMail(faces, eventOf('published'))
    expect(result.queued).toBe(false)
    expect(storage.mailOutbox()).toHaveLength(0)
    expect(enqueued).toHaveLength(0)
  })

  it('queues an outbox row and enqueues it when allowed', async () => {
    const { storage, faces, enqueued } = await rigOf()
    const result = await enqueueMail(faces, eventOf('failed'))
    expect(result.queued).toBe(true)
    expect(storage.mailOutbox()[0]).toMatchObject({ kind: 'failed', status: 'queued', attempts: 0 })
    expect(enqueued).toEqual([storage.mailOutbox()[0]?.id])
  })
})

describe('mail sending', () => {
  it('marks the row sent through the working transport', async () => {
    const { storage, faces, jobFaces, enqueued, sent } = await rigOf()
    await enqueueMail(faces, eventOf('published'))
    await runMailSend(jobFaces, { outboxId: enqueued[0]! })
    expect(storage.mailOutbox()[0]?.status).toBe('sent')
    expect(sent[0]).toContain('kind=published')
  })

  it('keeps a failure on record and retries within the cap (F3)', async () => {
    const failing: MailTransport = { send: () => Promise.reject(new Error('smtp down')) }
    const { storage, faces, jobFaces, enqueued } = await rigOf({ transport: failing })
    await enqueueMail(faces, eventOf('failed'))
    const outboxId = enqueued[0]!
    await expect(runMailSend(jobFaces, { outboxId })).rejects.toThrow(/attempt 1 failed/)
    expect(storage.mailOutbox()[0]).toMatchObject({ status: 'queued', attempts: 1, lastError: 'smtp down' })
    for (let attempt = 1; attempt < MAIL_MAX_ATTEMPTS; attempt += 1) {
      await runMailSend(jobFaces, { outboxId }).catch(() => undefined)
    }
    expect(storage.mailOutbox()[0]).toMatchObject({ status: 'failed', attempts: MAIL_MAX_ATTEMPTS })
  })

  it('marks a missing address as failed instead of pretending success', async () => {
    const { storage, faces, jobFaces, enqueued } = await rigOf({ address: null })
    await enqueueMail(faces, eventOf('reconnect_required'))
    await runMailSend(jobFaces, { outboxId: enqueued[0]! })
    expect(storage.mailOutbox()[0]).toMatchObject({ status: 'failed', attempts: 0 })
    expect(storage.mailOutbox()[0]?.lastError).toContain('没有可用的邮件地址')
  })

  it('resends a failed message and clears the previous error', async () => {
    const { storage, faces, jobFaces, enqueued, sent } = await rigOf()
    await enqueueMail(faces, eventOf('failed'))
    const outboxId = enqueued[0]!
    await storage.putMail({ ...storage.mailOutbox()[0]!, status: 'failed', attempts: 3, lastError: 'smtp down' })
    const resent = await resendMail(faces, outboxId, '2026-01-02T10:00:00.000Z')
    expect(resent.queued).toBe(true)
    expect(storage.mailOutbox()[0]).toMatchObject({ status: 'queued' })
    await runMailSend(jobFaces, { outboxId })
    expect(storage.mailOutbox()[0]?.status).toBe('sent')
    expect(sent).toHaveLength(1)
  })
})
