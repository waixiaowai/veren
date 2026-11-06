/**
 * 页面与工具共享的运行时：装配期槽位、全名工具名、首屏送达、主体解析。
 *
 * 槽位由 `apply` 的唯一 effect 在页面注册成功后绑定；页面体与工具定义只从槽位
 * 取运行时，未绑定即取是装配错误（fail loud）。行为主体从页面 URL 的查询串解析
 * ——页面会话提供主体，主体不是工具参数。
 *
 * The runtime shared by pages and tools: the assembly-time slot, full tool
 * names, first-screen delivery and actor resolution.
 *
 * The slot is bound by `apply`'s single effect right after page registration;
 * bodies and tool definitions read the runtime only from the slot, and reading it
 * unbound is an assembly error (fail loud). The acting person is parsed from the
 * page URL's query string — the page session supplies the actor, and the actor is
 * never a tool argument.
 * @module @veren/economy-app/runtime
 */
import type { ContentBlock } from '@deepseek-ai/dsh-llm'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type { Actor } from '@veren/economy'
import { asControllerId, asPersonId } from '@veren/economy-domain'
import type { PageFC } from '@veren/prompt-page'
import { APP_TOOL_PREFIX } from './definition.ts'
import { failureText } from './text.ts'
import type { AppRuntime, FocusRef, PageScope } from './types.ts'
// 类型合并扩充：复用宿主的 app/page 消息源。形状必须与 app-host 的声明逐字一致
// ——TS 接口合并规则下两处同键成员类型不同会直接报错，漂移无处藏身。
// Type-merge extension: reuse the host's app/page message source. The shape must
// match app-host's declaration verbatim — under TS interface merging, same-key
// members with different types are a hard error, so the two cannot drift apart.
declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    /** A page session's PAGE block (app-host) and the page body's own followups. @persistenceSource user */
    'app/page': { kind: 'app/page' }
  }
}

/** 页面会话的真实 Agent（从 PageFC 的第二参数推导，不另造别名） / the page session's real Agent */
export type PageAgent = Parameters<PageFC>[1]

/** 页面消息源（与宿主 PAGE 块同源）/ the page message source (the same source as the host PAGE block) */
const PAGE_SOURCE = 'app/page' as const

/** 装配期绑定的运行时槽位 / the runtime slot bound at assembly time */
let bound: AppRuntime | undefined

/**
 * 绑定运行时并返回上一个绑定（测试/热更新用）。
 * Bind the runtime and return the previous binding (tests/HMR).
 * @param runtime - the runtime to bind, or undefined to clear.
 * @returns the previous binding.
 */
export function bindRuntime(runtime: AppRuntime | undefined): AppRuntime | undefined {
  const previous = bound
  bound = runtime
  return previous
}

/** 取绑定的运行时；未绑定 = 装配错误 fail loud / read the bound runtime; unbound = assembly error */
export function requireRuntime(): AppRuntime {
  if (bound === undefined) {
    throw new Error('[economy-app] the runtime is not bound; the app wiring must run before pages open')
  }
  return bound
}

/** 对外工具全名：`<前缀>__<本地名>` / the external tool name */
export function externalName(localName: string): string {
  return `${APP_TOOL_PREFIX}__${localName}`
}

/** 把一条文本作为新消息推进上下文（页面自己的送达路径） / push one text into the context as a new message */
export function followupText(agent: PageAgent, text: string): void {
  agent.followup(createUserMessage({ content: [{ type: 'text', text }] as ContentBlock[], source: { kind: PAGE_SOURCE } }))
}

/**
 * 首屏读取：组件体自己的生命周期（effect 发起、followup 送达，宿主不经手取数）。
 * 读取失败把失败原因作为文本送达——绝不静默空白。effect 先绑定会话到执行主体：
 * 模型用量归属以此为准，绑定失败只影响归属，不阻塞读取。
 * The first-screen read: the body's own lifecycle (an effect starts it, a followup
 * delivers it; the host touches no data). A failed read delivers its reason as
 * text — never a silent blank. The effect first binds the session to its actor:
 * model-usage attribution keys on that binding, and a binding failure only affects
 * attribution, never the read.
 * @param agent - the page session's agent.
 * @param label - the effect's diagnostic label.
 * @param scope - the page scope carrying the actor.
 * @param read - the read to deliver.
 */
export function scheduleFirstScreen(
  agent: PageAgent, label: string, scope: PageScope, read: () => Promise<string>,
): void {
  agent.ctx.effect(async () => {
    if (scope.actor !== undefined) {
      try {
        await requireRuntime().bindSession({
          sessionId: agent.session.id, personId: scope.actor.personId, controllerId: scope.actor.controllerId,
        })
      } catch {
        // 归属失败不是读取失败：页面仍然展示数据，用量桥只会少一条归属。
        // Attribution failure is not a read failure: the page still shows data and only the
        // usage bridge misses one attribution.
      }
    }
    let text: string
    try {
      text = await read()
    } catch (error: unknown) {
      text = failureText('首屏 / first screen', error)
    }
    followupText(agent, text)
    return async () => undefined
  }, label)
}

/**
 * 从页面参数解析行为主体：`personId` 与 `controllerId` 都由页面 URL 提供。
 * 缺任意一个即"未提供主体"——读面如实说明不可用，写工具一律拒绝。
 * Parse the acting person from the page params: both `personId` and
 * `controllerId` come from the page URL. A missing one means "no actor
 * supplied" — read surfaces say so honestly and write tools refuse.
 * @param params - page params (path + query).
 * @returns the actor, or undefined when the page supplied none.
 */
export function actorFromParams(params: Readonly<Record<string, unknown>>): Actor | undefined {
  const personId = textParam(params, 'personId')
  const controllerId = textParam(params, 'controllerId')
  if (personId === undefined || controllerId === undefined) return undefined
  return { personId: asPersonId(personId), controllerId: asControllerId(controllerId) }
}

/** 页面作用域：主体 + 本页路径参数 / the page scope: the actor plus this page's path params */
export function scopeOf(params: Readonly<Record<string, unknown>>): PageScope {
  const questId = textParam(params, 'questId')
  const assetId = textParam(params, 'assetId')
  const focus: FocusRef = { ...(questId === undefined ? {} : { questId }), ...(assetId === undefined ? {} : { assetId }) }
  return { actor: actorFromParams(params), focus }
}

/** 把主体带进新打开的页面 URL（主体随页面会话走，不进工具参数）/ carry the actor into a newly opened page url */
export function withActor(url: string, actor: Actor | undefined): string {
  if (actor === undefined) return url
  const query = new URLSearchParams({ personId: actor.personId, controllerId: actor.controllerId })
  return `${url}${url.includes('?') ? '&' : '?'}${query.toString()}`
}

/** 取一个非空字符串参数（空串 = 未提供）/ read a non-empty string param (empty = absent) */
export function textParam(params: Readonly<Record<string, unknown>>, key: string): string | undefined {
  const value = params[key]
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed.length === 0 ? undefined : trimmed
}

/** 预算周期起点：当日零点（服务面要求毫秒时间戳）/ the budget period start: local midnight in epoch ms */
export function startOfDay(now: number): number {
  const date = new Date(now)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}
