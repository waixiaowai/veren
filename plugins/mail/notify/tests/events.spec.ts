/**
 * 事件面的端到端行为：真实 cordis 上下文派发事件，假 mail 服务收触发。
 *
 * 这里用真实 `Context` 而不是替身：作用域过滤、`{ global: true }`、以及
 * `ctx.effect` 的逆序注销都只有真实派发才测得到。每条用例自带上下文，
 * 在 afterEach 中释放，保证并发安全。
 *
 * End-to-end behaviour of the event face: a real cordis context dispatches the
 * event and a fake mail service receives the trigger.
 *
 * A real `Context` is deliberate: scope filtering, `{ global: true }`, and the
 * reverse-order disposal of `ctx.effect` are only observable through real
 * dispatch. Every case builds its own context and releases it, keeping the
 * specs concurrency-safe.
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { MailService, TriggerResult } from '@veren/mail'
import type { TaskId, TaskResult } from '@veren/task-center'
import { provideValue } from '@veren/core'
import { watchTaskCompletion } from '../src/events.ts'
import type { NoticeSettings } from '../src/notices.ts'

/** 默认投递设置：种子的 station-notice 与 host。 / The default settings: the seeded station-notice and host. */
const SETTINGS: NoticeSettings = { workflow: 'station-notice', recipients: ['host'] }

/** 受理结果。 / An accepted result. */
const ACCEPTED: TriggerResult = { transactionId: 'tx', acceptance: 'PROCESSED', recipientCount: 1 }

/** 每个用例的清理函数，按用例逆序执行。 / Per-case teardown, run in reverse order per case. */
const pending: (() => void)[] = []

afterEach(() => {
  while (pending.length > 0) pending.pop()?.()
})

/**
 * 把裸字符串标成任务 id：任务 id 是带品牌的类型，测试里只有一个构造点。
 * Brand a bare string as a task id; the branded type has exactly one construction point in these specs.
 *
 * @param value - 任务 id 的文本 / the task id text
 * @returns 带品牌的任务 id / the branded task id
 */
function taskId(value: string): TaskId {
  return value as TaskId
}

/**
 * 建立一个真实上下文，并把假 mail 服务按契约名挂上去。
 * Build a real context and mount a fake mail service under the contract name.
 *
 * @param result - trigger 的受理结果 / what trigger accepts with
 * @returns 上下文与可断言的 mail 替身 / the context and the assertable mail stand-in
 */
function hosted(result: TriggerResult = ACCEPTED): { ctx: Context; mail: MailService } {
  const ctx = new Context()
  pending.push(() => { void ctx.fiber.dispose() })
  const mail = { trigger: vi.fn(async () => result) } as unknown as MailService
  provideValue(ctx, 'mailService' as never, mail as never)
  return { ctx, mail }
}

/**
 * 等投递回调跑完：监听器里是 fire-and-forget，断言前必须让微任务队列排空。
 * Drain the fire-and-forget delivery before asserting.
 */
async function settle(): Promise<void> {
  await new Promise((resolve) => { setTimeout(resolve, 0) })
}

/**
 * 取第一次 trigger 调用的载荷，省去每处重复的窄化。
 * Read the first trigger call's payload, sparing each case the same narrowing.
 *
 * @param mail - 记录调用的假服务 / the recording stand-in
 * @returns 第一次调用的载荷 / the payload of the first call
 */
function firstPayload(mail: MailService): { title: string; body: string } {
  return (mail.trigger as ReturnType<typeof vi.fn>).mock.calls[0][0].payload as { title: string; body: string }
}

describe('watchTaskCompletion', () => {
  it('delivers a notice naming the task when it completes', async () => {
    const { ctx, mail } = hosted()
    watchTaskCompletion(ctx, SETTINGS)
    ctx.emit('task-center/completed', { taskId: taskId('task-1'), appId: 'a', result: { summary: '全部迁移完成。' } })
    await settle()
    expect(mail.trigger).toHaveBeenCalledWith(expect.objectContaining({
      name: 'station-notice',
      to: [{ kind: 'subscriber', subscriberId: 'host' }],
      transactionId: 'mail-notify:task:task-1',
    }))
    const payload = firstPayload(mail)
    expect(payload.title).toBe('任务完成：task-1')
    expect(payload.body).toContain('全部迁移完成。')
  })

  it('uses a transaction id derived from the task so a replay cannot deliver twice', async () => {
    const { ctx, mail } = hosted()
    watchTaskCompletion(ctx, SETTINGS)
    ctx.emit('task-center/completed', { taskId: taskId('task-9'), appId: 'a', result: { summary: 's' } })
    await settle()
    const call = (mail.trigger as ReturnType<typeof vi.fn>).mock.calls[0][0] as { transactionId: string }
    expect(call.transactionId).toBe('mail-notify:task:task-9')
  })

  it('carries the claimant session as the notice source', async () => {
    const { ctx, mail } = hosted()
    watchTaskCompletion(ctx, SETTINGS)
    ctx.emit('task-center/completed', {
      taskId: taskId('task-2'), appId: 'a', result: { summary: 's' }, sessionId: 'sess-7',
    })
    await settle()
    expect(mail.trigger).toHaveBeenCalledWith(expect.objectContaining({ sourceSessionId: 'sess-7' }))
  })

  it('falls back to the id when the task center is absent', async () => {
    const { ctx, mail } = hosted()
    watchTaskCompletion(ctx, SETTINGS)
    const result: TaskResult = { summary: 's' }
    ctx.emit('task-center/completed', { taskId: taskId('task-3'), appId: 'a', result })
    await settle()
    expect(firstPayload(mail).title).toBe('任务完成：task-3')
  })
})

describe('disposal safety', () => {
  it('stops delivering task notices once the subscription is disposed', async () => {
    const { ctx, mail } = hosted()
    const dispose = watchTaskCompletion(ctx, SETTINGS)
    dispose()
    ctx.emit('task-center/completed', { taskId: taskId('task-4'), appId: 'a', result: { summary: 's' } })
    await settle()
    expect(mail.trigger).not.toHaveBeenCalled()
  })

  it('delivers exactly once per event, not once per active subscription', async () => {
    const { ctx, mail } = hosted()
    watchTaskCompletion(ctx, SETTINGS)
    ctx.emit('task-center/completed', { taskId: taskId('task-5'), appId: 'a', result: { summary: 's' } })
    await settle()
    expect(mail.trigger).toHaveBeenCalledTimes(1)
  })

  it('stops notifying after a simulated HMR reload of the same row', async () => {
    // HMR 重装 = 旧 fiber 释放、新 fiber 装配。旧订阅必须随释放消失，否则一次事件会发两条通知。
    // An HMR reload releases the old fiber and mounts a new one; a surviving
    // old subscription would send two notices for one event.
    const { ctx, mail } = hosted()
    const fiber = ctx.plugin({ name: 'probe', inject: [], apply: (scope: Context) => {
      scope.effect(() => watchTaskCompletion(scope, SETTINGS), 'probe:watch')
    } })
    await fiber
    await fiber.dispose()
    watchTaskCompletion(ctx, SETTINGS)
    ctx.emit('task-center/completed', { taskId: taskId('task-6'), appId: 'a', result: { summary: 's' } })
    await settle()
    expect(mail.trigger).toHaveBeenCalledTimes(1)
  })
})

describe('shutdown', () => {
  // 任务完成通知挂在 emit 型事件上，宿主不 await 监听器；卸载必须等到飞行中的投递
  // 落定，否则进程退出会把执行链从中间砍断，留下一条永远 pending 的链——看起来像
  // 发了，其实没有。
  //
  // The task notice hangs on an emit event, which the host does not await;
  // unload must wait for in-flight deliveries, or process exit cuts the chain
  // in half and leaves it pending forever — it looks sent and was not.
  it('holds the disposer until an in-flight notice settles', async () => {
    const ctx = new Context()
    pending.push(() => { void ctx.fiber.dispose() })
    let release: (() => void) | undefined
    const mail = {
      trigger: vi.fn(() => new Promise<TriggerResult>((resolve) => {
        release = () => { resolve(ACCEPTED) }
      })),
    } as unknown as MailService
    provideValue(ctx, 'mailService' as never, mail as never)
    const dispose = watchTaskCompletion(ctx, SETTINGS)
    ctx.emit('task-center/completed', { taskId: taskId('task-slow'), appId: 'a', result: { summary: 's' } })
    let settled = false
    const disposal = Promise.resolve(dispose()).then(() => { settled = true })
    await new Promise((resolve) => { setTimeout(resolve, 10) })
    // 投递还没结束，卸载就不能算完。
    // The delivery has not finished, so disposal must not consider itself done.
    expect(settled).toBe(false)
    release?.()
    await disposal
    expect(settled).toBe(true)
    expect(mail.trigger).toHaveBeenCalledTimes(1)
  })
})
