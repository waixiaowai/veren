/**
 * 投递面的纪律：有 mail 就发、没 mail 就静默、没收件人就不发、失败只记日志。
 *
 * 这里刻意用一个满足 `get` 契约的假上下文而不是真实 Context——投递面只碰
 * `get` 与 `logger`，事件订阅才需要真实派发。
 *
 * The delivery face's discipline: send with mail, stay silent without it, never
 * send to nobody, and log a failure instead of throwing.
 *
 * A fake context implementing the `get` contract is deliberate here: the
 * delivery face touches only `get` and `logger`, while only event subscription
 * needs real dispatch.
 */

import { describe, expect, it, vi } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import type { MailService, TriggerResult } from '@veren/mail'
import { deliverNotice, type NoticeSettings } from '../src/notices.ts'

/** 默认投递设置：种子的 station-notice 与 host。 / The default settings: the seeded station-notice and host. */
const SETTINGS: NoticeSettings = { workflow: 'station-notice', recipients: ['host'] }

/** 一条通知载荷。 / One notice payload. */
const PAYLOAD = { title: '任务完成：T', body: '完成了。' }

/**
 * 假 mail 服务：记录 trigger 调用。
 * A fake mail service that records trigger calls.
 *
 * @param result - 要返回的受理结果 / the acceptance to return
 * @returns 一个只实现 trigger 的服务替身 / a stand-in implementing trigger only
 */
function fakeMail(result?: TriggerResult): MailService {
  const accepted: TriggerResult = result ?? { transactionId: 'tx', acceptance: 'PROCESSED', recipientCount: 1 }
  return { trigger: vi.fn(async () => accepted) } as unknown as MailService
}

/**
 * 假上下文：`get` 按令牌名返回服务。
 * A fake context whose `get` returns the service by token name.
 *
 * @param mail - 邮件服务，缺省表示宿主没装 mail / the mail service; absent means the host has none
 * @returns 满足投递面所需契约的上下文 / a context satisfying what the delivery face needs
 */
function fakeCtx(mail: MailService | undefined): Context & { logger: { warn: ReturnType<typeof vi.fn> } } {
  const ctx = {
    get: (name: string) => (name === 'mailService' ? mail : undefined),
    logger: { warn: vi.fn() },
  }
  return ctx as unknown as Context & { logger: { warn: ReturnType<typeof vi.fn> } }
}

describe('deliverNotice', () => {
  it('triggers the configured workflow for every recipient with a transaction id', async () => {
    const mail = fakeMail()
    const outcome = await deliverNotice(fakeCtx(mail), SETTINGS, PAYLOAD, 'tx-1', 'sess-1')
    expect(outcome).toBe('sent')
    expect(mail.trigger).toHaveBeenCalledWith({
      name: 'station-notice',
      payload: PAYLOAD,
      to: [{ kind: 'subscriber', subscriberId: 'host' }],
      transactionId: 'tx-1',
      sourceSessionId: 'sess-1',
    })
  })

  it('omits sourceSessionId rather than sending undefined', async () => {
    const mail = fakeMail()
    await deliverNotice(fakeCtx(mail), SETTINGS, PAYLOAD, 'tx-1')
    expect(mail.trigger).toHaveBeenCalledWith(expect.not.objectContaining({ sourceSessionId: expect.anything() }))
  })

  it('reports absent and sends nothing when the host has no mail service', async () => {
    const outcome = await deliverNotice(fakeCtx(undefined), SETTINGS, PAYLOAD, 'tx-1')
    expect(outcome).toBe('absent')
  })

  it('reports skipped without calling mail when no recipient is configured', async () => {
    const mail = fakeMail()
    const outcome = await deliverNotice(fakeCtx(mail), { ...SETTINGS, recipients: [] }, PAYLOAD, 'tx-1')
    expect(outcome).toBe('skipped')
    expect(mail.trigger).not.toHaveBeenCalled()
  })

  it('reports skipped when the trigger was refused rather than processed', async () => {
    const mail = fakeMail({ transactionId: 'tx', acceptance: 'NOT_ACTIVE', recipientCount: 0 })
    await expect(deliverNotice(fakeCtx(mail), SETTINGS, PAYLOAD, 'tx-1')).resolves.toBe('skipped')
  })

  it('contains a delivery failure as a log line instead of throwing', async () => {
    const mail = fakeMail()
    ;(mail.trigger as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('boom'))
    const ctx = fakeCtx(mail)
    await expect(deliverNotice(ctx, SETTINGS, PAYLOAD, 'tx-1')).resolves.toBe('skipped')
    expect(ctx.logger.warn).toHaveBeenCalled()
  })

  it('passes the payload as a copy so a caller cannot mutate what was sent', async () => {
    const mail = fakeMail()
    await deliverNotice(fakeCtx(mail), SETTINGS, PAYLOAD, 'tx-1')
    const sent = (mail.trigger as ReturnType<typeof vi.fn>).mock.calls[0][0] as { payload: object }
    expect(sent.payload).not.toBe(PAYLOAD)
    expect(sent.payload).toEqual(PAYLOAD)
  })
})
