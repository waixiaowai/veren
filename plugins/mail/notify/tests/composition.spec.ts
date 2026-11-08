/**
 * 组合验收：真实 cordis 上下文 + 真实 `MailService`（内存存储 + 站点种子）
 * + 本包真实 `apply` 入口。
 *
 * 这是本包最重要的一条测试：它证明"宿主事件 → 自动通知 → 站内收件箱里真的
 * 多出一条消息"这条链路是通的，而不只是"trigger 被调用过"。假 mail 的用例
 * 只能证明调用，这里证明确切地落了投递。
 *
 * Composition acceptance: a real cordis context, the real `MailService` over an
 * in-memory store with the station seed, and this package's real `apply` entry.
 *
 * This is the package's most important spec: it proves the chain from host
 * event to a message genuinely landing in the station inbox, not merely that
 * `trigger` was called. The fake-mail cases prove the call; this one proves
 * delivery.
 */

import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { Session } from '@deepseek-ai/dsh-session'
import type { TaskId } from '@veren/task-center'
import { provideValue } from '@veren/core'
import { MailService, inAppProvider, MailStore } from '@veren/mail'
import type { ChannelKind } from '@veren/mail'
import type { ChannelProvider } from '../../core/src/deliver.ts'
import { ensureStationSeed } from '../../core/src/seed.ts'
import { fakeDomain, fakeStore } from '../../core/tests/fixtures.ts'
import { apply, Config } from '../src/index.ts'

/** 每个用例的清理函数。 / Per-case teardown. */
const pending: (() => void)[] = []

afterEach(() => {
  while (pending.length > 0) pending.pop()?.()
})

/**
 * 建立一个装了真实邮件服务的宿主，并装配本插件。
 * Build a host with a real mail service and mount this plugin.
 *
 * @returns 上下文、邮件服务与存储 / the context, the mail service, and the store
 */
async function hostWithMail(): Promise<{ ctx: Context; mail: MailService; store: MailStore }> {
  const ctx = new Context()
  pending.push(() => { void ctx.fiber.dispose() })
  const domain = fakeDomain()
  const store = fakeStore(domain)
  await ensureStationSeed(store)
  const providers = new Map<ChannelKind, ChannelProvider>([['in_app', inAppProvider]])
  const mail = new MailService(store, providers)
  provideValue(ctx, 'mailService' as never, mail as never)
  return { ctx, mail, store }
}

/**
 * 宿主默认配置：与 `cordis.patch.yml` 里那一行声明的取值一致。
 * The host's default config: the same values the package's patch row declares.
 *
 * @returns 配置 / the config
 */
function defaults(): Config {
  return { notifyOnTaskComplete: true, workflow: 'station-notice', recipients: ['host'] }
}

/**
 * 等投递泵把已受理的执行链推到站内收件箱。
 * Wait for the delivery pump to push an accepted chain into the station inbox.
 */
async function settle(): Promise<void> {
  await new Promise((resolve) => { setTimeout(resolve, 0) })
}

describe('mail-notify composition', () => {
  it('lands a real station message when a task completes', async () => {
    const { ctx, store } = await hostWithMail()
    apply(ctx, defaults())
    ctx.emit('task-center/completed', {
      taskId: 'task-88' as TaskId, appId: 'demo', result: { summary: '已完成全部迁移。' },
    })
    await settle()
    const messages = store.messages()
    expect(messages.length).toBeGreaterThan(0)
    const delivered = messages[0]
    expect(delivered.subscriberId).toBe('host')
    expect(delivered.channel).toBe('in_app')
    expect(delivered.content).toContain('已完成全部迁移。')
    expect(delivered.subject).toContain('task-88')
  })

  it('records an execution run so the activity view can explain the delivery', async () => {
    const { ctx, store } = await hostWithMail()
    apply(ctx, defaults())
    ctx.emit('task-center/completed', { taskId: 'task-run' as TaskId, appId: 'demo', result: { summary: 's' } })
    await settle()
    const run = store.runs()[0]
    expect(run.transactionId).toBe('mail-notify:task:task-run')
  })

  it('never sends a session-end notice, whatever a session does', async () => {
    // 真机上这一条曾把收件箱淹成"某某会话已结束"；现在会话收束的汇报由模型自己写。
    // Live, this used to flood the inbox with "some session ended"; the closing
    // report is the model's own to write now.
    const { ctx, store } = await hostWithMail()
    apply(ctx, defaults())
    const session = { id: 'sess-quiet', header: {} } as unknown as Session
    await ctx.parallel('session/flush', session)
    ctx.emit('session/disposed', session)
    await settle()
    expect(store.messages()).toHaveLength(0)
  })

  it('stays silent when the plugin is mounted with the switch off', async () => {
    const { ctx, store } = await hostWithMail()
    apply(ctx, { ...defaults(), notifyOnTaskComplete: false })
    ctx.emit('task-center/completed', { taskId: 'task-off' as TaskId, appId: 'demo', result: { summary: 's' } })
    await settle()
    expect(store.messages()).toHaveLength(0)
  })

  it('loads without a mail service and never throws', async () => {
    const ctx = new Context()
    pending.push(() => { void ctx.fiber.dispose() })
    apply(ctx, defaults())
    expect(() => {
      ctx.emit('task-center/completed', { taskId: 'task-plain' as TaskId, appId: 'demo', result: { summary: 's' } })
    }).not.toThrow()
    await settle()
  })
})
