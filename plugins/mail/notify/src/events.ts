/**
 * 事件面：把宿主生命周期接到通知投递上。
 *
 * 两个触发源，各自一个文件动作，互不耦合：
 * - 任务完成：`task-center/completed`（任务中心在落 done 之后广播）。
 * - 会话结束：`session/disposed`（会话离开存储时广播一次）。
 *
 * 为什么不用 `agent/turn-stopping` 或 `turn/end`：前者是 serial 且被 await，
 * 一个慢监听器会拖住这一轮的收尾；后者每轮都触发，通知会变成噪音。会话级
 * 结束（disposed）才对应"这个会话用完了"这一件事。
 *
 * The event face: connects host lifecycle to notice delivery.
 *
 * Two sources, one file action each, decoupled from one another:
 * - task completion: `task-center/completed`, broadcast after the done state commits;
 * - session end: `session/disposed`, broadcast once when a session leaves the store.
 *
 * Why not `agent/turn-stopping` or `turn/end`: the former is serial and awaited,
 * so one slow listener delays the turn's close; the latter fires every turn,
 * which would turn notices into noise. Session-level disposal is what "this
 * session is done being used" actually means.
 *
 * @module @veren/mail-notify/events
 */

import type { Context } from '@deepseek-ai/cordis'
import type { TaskCenterService, TaskId, TaskResult } from '@veren/task-center'
import { defineToken, get, type Token } from '@veren/core'
import { deliverNotice, type NoticeSettings } from './notices.ts'
import { taskCompletionNotice } from './payload.ts'

/**
 * 任务中心服务令牌：契约名与 @veren/task-center 的 `TASK_CENTER_NAME` 一致。
 * 这里不运行时导入该包，任务中心缺席时本插件照常加载，只是不订阅任务事件。
 *
 * The task center token: the contract name equals @veren/task-center's
 * `TASK_CENTER_NAME`. The package is never imported at runtime, so this plugin
 * loads with the task center absent and simply skips the task subscription.
 */
const TaskCenterName: Token<TaskCenterService> = defineToken<TaskCenterService>('taskCenter')

/**
 * 飞行中投递的登记簿：让卸载等它们落定。
 *
 * 关停期间的事件仍要发得出去。宿主对 emit 型事件不 await 监听器，因此投递的
 * Promise 只能靠这份登记簿在卸载时被等到；否则进程退出会把它从中间砍断，
 * 留下一条永远 pending 的执行链——那比不发更糟，因为它看起来像是发了。
 *
 * The in-flight delivery registry: lets unload wait for them.
 *
 * Events during shutdown still have to go out. The host does not await `emit`
 * listeners, so this registry is what waits for their promises on unload;
 * otherwise process exit cuts a delivery in half and leaves a chain pending
 * forever — worse than not sending, because it looks like it was sent.
 */
class InFlight {
  private readonly running = new Set<Promise<unknown>>()

  /**
   * 登记一次投递；它天生不会 reject（投递面自己吞掉失败），因此登记是无损的。
   * Register one delivery; it never rejects (the delivery face contains failures), so registering loses nothing.
   *
   * @param work - 正在进行的投递 / the delivery in progress
   * @returns 同一个投递，供监听器原样返回 / the same delivery, for the listener to return
   */
  track(work: Promise<unknown>): Promise<unknown> {
    this.running.add(work)
    void work.finally(() => { this.running.delete(work) })
    return work
  }

  /**
   * 等当前登记的所有投递落定。
   * Wait for every currently registered delivery to settle.
   *
   * @returns 全部落定后 resolve / resolves once all have settled
   */
  async settle(): Promise<void> {
    await Promise.allSettled([...this.running])
  }
}

/**
 * 订阅任务完成并投递通知。
 *
 * 载荷只带了 id 与摘要，标题要回头查任务记录——查不到就降级为只报 id，
 * 绝不因为查不到而不发：任务确实完成了，这件事本身就值得通知。
 *
 * 这里刻意**没有**会话结束的自动通知。试过两版都不对：挂在 `session/disposed`
 * 上会因进程退出截断而留下永远 pending 的执行链；改挂 `session/flush` 能投出去，
 * 但 flush 在每个落盘检查点都触发，于是每个会话、每场子会话结束都发一条
 * "某会话已结束"——只有状态、没有内容，很快变成噪音。会话收束该说的话是
 * "这轮干了什么、结果如何、还差什么"，那是模型自己才写得出的总结，所以它归
 * skill 管（模型调用 `mail_send`），不归事件管。
 *
 * Subscribe to task completion and deliver the notice.
 *
 * The payload carries only the id and the summary, so the title comes from a
 * lookup. A failed lookup degrades to naming the id rather than skipping the
 * notice: the task did finish, and that alone is worth reporting.
 *
 * There is deliberately **no** automatic session-end notice. Both attempts were
 * wrong: on `session/disposed` process exit cut the chain and left it pending
 * forever; on `session/flush` it did deliver, but flush fires at every
 * durability checkpoint, so every session and every child session produced
 * "some session ended" — state, no content, noise within a day. What a closing
 * session owes a reader is "what got done, how it went, what is left", which
 * only the model can write, so it belongs to the skill (the model calls
 * `mail_send`) rather than to an event.
 *
 * @param ctx - 宿主上下文 / the host context
 * @param settings - 投递设置 / the delivery settings
 * @returns 注销订阅的 disposer；它先停止订阅，再等飞行中的投递落定 / the disposer; it unsubscribes first, then waits for in-flight notices to settle
 */
export function watchTaskCompletion(ctx: Context, settings: NoticeSettings): () => void {
  const inFlight = new InFlight()
  const off = ctx.on('task-center/completed', ({ taskId, result, sessionId }) => {
    return inFlight.track(notifyCompletedTask(ctx, settings, { taskId, result, sessionId }))
  }, { global: true })
  return () => {
    off()
    return inFlight.settle()
  }
}

/**
 * 查标题后投递一条完成通知。
 * Look the title up, then deliver one completion notice.
 *
 * @param ctx - 宿主上下文 / the host context
 * @param settings - 投递设置 / the delivery settings
 * @param facts - 事件带来的身份与结果 / the identity and result the event carried
 */
async function notifyCompletedTask(
  ctx: Context,
  settings: NoticeSettings,
  facts: {
    readonly taskId: TaskId
    readonly result: TaskResult
    readonly sessionId?: string
  },
): Promise<void> {
  const title = await lookupTaskTitle(ctx, facts.taskId)
  const payload = taskCompletionNotice({
    taskId: facts.taskId,
    ...(title === undefined ? {} : { title }),
    summary: facts.result.summary,
    ...(facts.result.artifacts === undefined ? {} : { artifacts: facts.result.artifacts }),
  })
  await deliverNotice(ctx, settings, payload, `mail-notify:task:${facts.taskId}`, facts.sessionId)
}

/**
 * 读取任务标题；任务中心缺席、任务已不可见、或读取失败都返回 undefined。
 * Read a task's title; an absent task center, a vanished task, or a failed read all yield undefined.
 *
 * @param ctx - 宿主上下文 / the host context
 * @param taskId - 任务 id / the task id
 * @returns 标题，取不到时 undefined / the title, or undefined when unavailable
 */
async function lookupTaskTitle(ctx: Context, taskId: TaskId): Promise<string | undefined> {
  const taskCenter = get(ctx, TaskCenterName)
  if (taskCenter === undefined) return undefined
  try {
    const record = await taskCenter.get(taskId)
    return record?.title
  } catch (error: unknown) {
    // 标题只是润色：读不到就退化成只报 id，不影响通知本身。
    // The title is decoration: when unreadable the notice names the id instead, and the notice still goes out.
    ctx.logger.warn('[veren-mail-notify] task %s title lookup failed: %s', taskId, String(error))
    return undefined
  }
}

