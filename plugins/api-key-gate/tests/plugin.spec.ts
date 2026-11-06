/**
 * Plugin entry: config resolution, route installation, and disposal.
 * 插件入口：配置解析、路由安装与卸载。
 */

import { describe, expect, it, vi } from 'vitest'
import type { Config } from '../src/index.ts'
import { apply, Config, installGate, name } from '../src/index.ts'
import type { EntryPolicy, EntryServices } from '../src/entry.ts'
import type { GateWebServer } from '../src/listener.ts'

/** A config with schema defaults applied, as the Loader delivers it. 已应用 schema 默认值的配置，与 Loader 投递形态一致。 */
function configOf(overrides: Partial<Config> = {}): Config {
  return {
    apiKey: 'k',
    allowQueryParam: true,
    keyHeader: 'x-dsh-api-key',
    // The index is only read when a request is served, so load just needs a
    // settled path rather than an existing file.
    // 入口页只在服务请求时读取，因此加载期只需要一个确定的路径，不要求文件存在。
    distIndex: 'C:/tmp/unused-index.html',
    ...overrides,
  }
}

/**
 * A minimal web server double recording routes and their disposers.
 * 记录路由及其释放器的 web server 替身。
 */
function webServerDouble(): {
  webServer: GateWebServer
  routes: Map<string, () => void>
  disposed: string[]
  fallbackCalls: () => number
} {
  const routes = new Map<string, () => void>()
  const disposed: string[] = []
  const state = { fallback: 0 }
  const webServer = {
    // A modern host build: resolveListenerFacts settles the origin from this.
    // 现代宿主构建：resolveListenerFacts 由此确定 origin。
    getOrigin: () => 'http://127.0.0.1:3080',
    register: (route: { kind: string, path: string }) => {
      const key = `${route.kind} ${route.path}`
      routes.set(key, () => {
        disposed.push(key)
        routes.delete(key)
      })
      return () => {
        disposed.push(key)
        routes.delete(key)
      }
    },
    registerFallback: () => {
      state.fallback += 1
      return () => {}
    },
  } as unknown as GateWebServer
  return { webServer, routes, disposed, fallbackCalls: () => state.fallback }
}

/** A context double that runs effects and tracks their disposers. 执行 effect 并跟踪其释放器的 context 替身。 */
function contextDouble(webServer: GateWebServer): {
  ctx: Parameters<typeof installGate>[0]
  disposers: (() => void)[]
  listeners: Map<string, unknown>
} {
  const disposers: (() => void)[] = []
  const listeners = new Map<string, unknown>()
  const ctx = {
    webServer,
    logger: { warn: vi.fn() },
    effect: (factory: () => () => void) => {
      disposers.push(factory())
      return () => {}
    },
    on: (event: string, listener: unknown) => {
      listeners.set(event, listener)
      return () => { listeners.delete(event) }
    },
  }
  return { ctx: ctx as unknown as Parameters<typeof installGate>[0], disposers, listeners }
}

const POLICY: EntryPolicy = { apiKey: 'k', headerName: 'x-dsh-api-key', allowQuery: true }
const SERVICES: EntryServices = {
  connection: { authenticatedUrl: (base: string) => base } as unknown as EntryServices['connection'],
  origin: 'http://127.0.0.1:3080',
}

describe('name', () => {
  it('is the documented plugin identifier', () => {
    expect(name).toBe('web-api-key-gate')
  })
})

describe('config validation (fail loud at load)', () => {
  /** Run the plugin's apply against a double ctx and return a thunk that performs it. */
  function applyWith(config: Config): () => void {
    const { webServer } = webServerDouble()
    const { ctx } = contextDouble(webServer)
    return () => { apply(ctx, config) }
  }

  it('exports apply as the Loader entry', () => {
    expect(typeof apply).toBe('function')
  })

  it('keeps schema defaults when optional fields are omitted', () => {
    const resolved = Config({ apiKey: 'k' }) as Config
    expect(resolved.allowQueryParam).toBe(true)
    expect(resolved.keyHeader).toBe('x-dsh-api-key')
  })

  it('rejects a missing apiKey at the schema', () => {
    // `required()` rejects absence; an empty string is legal for z.string(),
    // which is exactly why resolvePolicy owns the empty-string refusal below.
    // `required()` 拒绝缺省；对 z.string() 而言空串是合法的，这正是下方
    // resolvePolicy 负责拒绝空串的原因。
    expect(() => (Config as unknown as (value: unknown) => Config)({}))
      .toThrow(/apiKey/u)
  })

  it('applies against a healthy config without throwing', () => {
    expect(applyWith(configOf())).not.toThrow()
  })

  it('refuses a whitespace-only key at resolve time', () => {
    expect(applyWith(configOf({ apiKey: '   ' }))).toThrow(/apiKey is empty/u)
  })

  it('refuses a policy with neither carrier enabled', () => {
    expect(applyWith(configOf({ allowQueryParam: false, keyHeader: '' })))
      .toThrow(/no request could ever present a key/u)
  })
})

describe('installGate', () => {
  it('claims only the free entry seats and the data gate', () => {
    const { webServer, routes } = webServerDouble()
    const { ctx, listeners } = contextDouble(webServer)
    installGate(ctx, SERVICES, POLICY)
    expect([...routes.keys()].sort()).toEqual(['exact /', 'exact /index.html'])
    expect([...listeners.keys()]).toEqual(['connection/request'])
  })

  it('never claims an official route (/api, /connect, /auth)', () => {
    const { webServer, routes } = webServerDouble()
    const { ctx } = contextDouble(webServer)
    installGate(ctx, SERVICES, POLICY)
    const claimed = [...routes.keys()].map(key => key.split(' ')[1])
    for (const official of ['/api', '/connect', '/auth', '/login']) {
      expect(claimed.some(path => path === official || path?.startsWith(`${official}/`))).toBe(false)
    }
  })

  it('registers no fallback owner, leaving the dist server in place', () => {
    const { webServer, fallbackCalls } = webServerDouble()
    const { ctx } = contextDouble(webServer)
    installGate(ctx, SERVICES, POLICY)
    expect(fallbackCalls()).toBe(0)
  })

  it('disposes every registration in reverse order', () => {
    const { webServer, routes } = webServerDouble()
    const { ctx, disposers, listeners } = contextDouble(webServer)
    installGate(ctx, SERVICES, POLICY)
    expect(disposers).toHaveLength(3)
    for (const dispose of disposers.reverse()) dispose()
    expect(routes.size).toBe(0)
    expect(listeners.size).toBe(0)
  })
})
