/**
 * 测试驱动：假会话 agent（记录工具登记、首屏 followup 与 effect）、页面挂载、
 * 假注册宿主（可注入第 N 页失败）、工具端口与工具调用。
 *
 * Test drivers: a fake session agent (recording tool registrations, first-screen
 * followups and effects), page mounting, a fake registration host (failing at the
 * Nth page on demand), tool ports and tool invocation.
 * @module @veren/economy-app/tests/helpers/harness
 */
import type { ToolDefinition, ToolRunContext } from '@deepseek-ai/dsh-tools'
import type { Actor } from '@veren/economy'
import { asControllerId, asPersonId } from '@veren/economy-domain'
import { defineComponentPage } from '@veren/prompt-page'
import type { ComponentPageMeta, PageFC } from '@veren/prompt-page'
import type { AppPageRegistrar, ApplicationDefinition } from '@veren/app-registry'
import type { AppHost } from '../../src/app-host.ts'
import type { AppRuntime, FocusRef, ToolPorts } from '../../src/types.ts'
import type { FakeEconomy } from './fake-economy.ts'

/** 一个固定主体（p-1 控制于 c-1）/ one fixed actor (p-1 controlled by c-1) */
export function actorFixture(): Actor {
  return { personId: asPersonId('p-1'), controllerId: asControllerId('c-1') }
}

/** 由假服务构造页面运行时（导航、绑定与时钟都可预测）/ the page runtime over the fake service */
export function runtimeOf(fake: FakeEconomy): AppRuntime {
  return {
    economy: fake.face,
    readLimit: 50,
    openUrl: async url => ({ sessionId: 'session-opened', url, title: url }),
    bindSession: async () => undefined,
    now: () => 1_700_000_100_000,
  }
}

/** 工具端口 / the tool ports */
export function portsOf(fake: FakeEconomy, actor: Actor | undefined, focus: FocusRef = {}): ToolPorts {
  return { runtime: runtimeOf(fake), scope: { actor, focus } }
}

/** 假会话 agent 与断言源 / the fake session agent plus its assertion sources */
export interface FakeAgentState {
  readonly agent: never
  readonly registered: string[]
  readonly followups: string[]
  /** 等全部 effect 落定（首屏 followup 已送达）/ wait for every effect (the first-screen followup delivered) */
  flush(): Promise<void>
}

/** 构造假会话 agent / build the fake session agent */
export function fakeAgent(): FakeAgentState {
  const registered: string[] = []
  const followups: string[] = []
  const effects: Array<Promise<unknown>> = []
  const agent = {
    ctx: {
      tools: { register: (definition: { name: string }) => { registered.push(definition.name); return () => undefined } },
      effect: (run: () => unknown) => {
        effects.push(Promise.resolve(run()))
        return async () => undefined
      },
    },
    session: { id: 'spec-session', header: { id: 'spec-session' } },
    followup: (message: { readonly content: ReadonlyArray<{ readonly type: string; readonly text?: string }> }) => {
      for (const block of message.content) if (block.text !== undefined) followups.push(block.text)
    },
  }
  return {
    agent: agent as never,
    registered,
    followups,
    flush: async () => { await Promise.all(effects) },
  }
}

/** 挂载一页（一次性渲染）并驱动首屏 / mount one page and drive its first screen */
export async function mountPage(
  component: PageFC<never>,
  meta: ComponentPageMeta<never>,
  params: Record<string, string>,
): Promise<{ readonly body: string; readonly registered: string[]; readonly followups: string[] }> {
  const fake = fakeAgent()
  const body = defineComponentPage(component, meta).live.mount(params, fake.agent)
  await fake.flush()
  return { body, registered: fake.registered, followups: fake.followups }
}

/** 假注册宿主的记录 / the fake registration host's records */
export interface FakeHostRecord {
  readonly host: AppHost
  readonly definitions: ApplicationDefinition[]
  readonly pages: Array<{ readonly name: string; readonly url: string }>
  /** 逆序回滚记录 / the reverse-rollback log */
  readonly disposed: string[]
}

/**
 * 假注册宿主：`failAt` > 0 时第 N 次页面注册抛错（回滚用例用）。
 * The fake registration host: with `failAt` > 0 the Nth page registration throws
 * (for the rollback case).
 * @param failAt - 1-based page index that fails, or -1 for none.
 * @returns the record.
 */
export function fakeHost(failAt = -1): FakeHostRecord {
  const definitions: ApplicationDefinition[] = []
  const pages: Array<{ readonly name: string; readonly url: string }> = []
  const disposed: string[] = []
  let registered = 0
  const registrar = {
    register: (componentOrRegistration: unknown, meta?: ComponentPageMeta<never>) => {
      void componentOrRegistration
      registered += 1
      if (registered === failAt) throw new Error(`page registration ${String(failAt)} failed`)
      const name = meta?.name ?? 'unnamed'
      pages.push({ name, url: meta?.url ?? '' })
      return () => { disposed.push(`page:${name}`) }
    },
  } as unknown as AppPageRegistrar
  const host: AppHost = {
    registerApp: definition => {
      definitions.push(definition)
      return () => { disposed.push('app') }
    },
    pageRegistrar: () => registrar,
  }
  return { host, definitions, pages, disposed }
}

/** 工具调用所需的执行上下文 / the execution context one tool call needs */
export const EXECUTION = { agent: { session: { header: { id: 'spec-session' } } } } as never

/** 工具结果的可断言视图 / the assertable view of one tool outcome */
export interface ToolOutcomeView {
  readonly ok: boolean
  readonly code?: string
  readonly text?: string
  readonly message?: string
  readonly retryable?: boolean
}

/** 调用一个工具 / invoke one tool */
export async function callTool(
  tool: ToolDefinition,
  args: Record<string, unknown> = {},
  exec: ToolRunContext = EXECUTION,
): Promise<ToolOutcomeView> {
  return await tool.execute(args, exec) as ToolOutcomeView
}
