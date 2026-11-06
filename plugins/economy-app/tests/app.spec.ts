/**
 * 装配与矩阵门禁：应用定义先行、十页按产品页顺序注册、任何一步失败逆序回滚、
 * 卸载逆序撤销；工具本地名 ≤24 字符且应用内唯一，矩阵只引用已定义的工具。
 * Assembly and matrix gates: the definition first, ten pages in product order,
 * reverse rollback on any failing step, reverse unwinding on dispose; local tool
 * names stay ≤24 chars and app-unique, and the matrix only names defined tools.
 */
import { describe, expect, it } from 'vitest'
import { registerEconomyApp } from '../src/app-host.ts'
import { APP_DEFINITION, APP_ID, PAGE_URLS } from '../src/definition.ts'
import { externalName } from '../src/runtime.ts'
import { LOCAL_TOOL_NAMES, PAGE_TOOL_MATRIX } from '../src/tools.ts'
import type { PageName } from '../src/definition.ts'
import { fakeHost } from './helpers/harness.ts'

/** 产品页顺序（P-HOME … P-POLICY）/ the product page order (P-HOME … P-POLICY) */
const PAGE_ORDER: readonly PageName[] = ['home', 'quests', 'quest', 'market', 'asset', 'craft', 'inventory', 'wallet', 'forum', 'policy']

describe('应用注册 / application registration', () => {
  it('先注册定义，再按产品页顺序注册十页', () => {
    const record = fakeHost()
    registerEconomyApp(record.host)
    expect(record.definitions).toHaveLength(1)
    expect(record.definitions[0]?.id).toBe(APP_ID)
    expect(record.definitions[0]?.entry).toBe('home')
    expect(record.definitions[0]?.toolPrefix).toBe('economy')
    expect(record.pages.map(page => page.name)).toEqual([...PAGE_ORDER])
    expect(record.pages.map(page => page.url)).toEqual(PAGE_ORDER.map(name => PAGE_URLS[name]))
  })

  it('任何一步失败都逆序回滚，不留"应用在、页面缺"', () => {
    const record = fakeHost(4)
    expect(() => registerEconomyApp(record.host)).toThrow('page registration 4 failed')
    // 第 4 页抛错前已登记 app + 前三页；回滚顺序 = 逆序
    // / before page 4 threw, the app plus three pages existed; the rollback is reverse order
    expect(record.disposed).toEqual(['page:quest', 'page:quests', 'page:home', 'app'])
    expect(record.pages.map(page => page.name)).toEqual(['home', 'quests', 'quest'])
  })

  it('disposer 逆序撤销十页与应用，且重复调用幂等', () => {
    const record = fakeHost()
    const dispose = registerEconomyApp(record.host)
    dispose()
    dispose()
    expect(record.disposed).toHaveLength(11)
    expect(record.disposed[0]).toBe('page:policy')
    expect(record.disposed[10]).toBe('app')
  })
})

describe('工具名矩阵 / tool-name matrix', () => {
  it('本地名 ≤24 字符、应用内唯一，全名为 <前缀>__<本地名>', () => {
    expect(LOCAL_TOOL_NAMES).toHaveLength(28)
    for (const local of LOCAL_TOOL_NAMES) {
      expect(local.length).toBeLessThanOrEqual(24)
      expect(externalName(local)).toBe(`economy__${local}`)
    }
    expect(new Set(LOCAL_TOOL_NAMES).size).toBe(LOCAL_TOOL_NAMES.length)
    expect(new Set(LOCAL_TOOL_NAMES.map(externalName)).size).toBe(LOCAL_TOOL_NAMES.length)
  })

  it('矩阵只引用已定义的工具，每页至少一件，全部工具都有页面挂载', () => {
    const named = Object.keys(PAGE_TOOL_MATRIX) as PageName[]
    expect(named).toEqual([...PAGE_ORDER])
    const used = new Set<string>()
    for (const page of PAGE_ORDER) {
      const tools = PAGE_TOOL_MATRIX[page]
      expect(tools.length).toBeGreaterThan(0)
      for (const local of tools) {
        expect(LOCAL_TOOL_NAMES).toContain(local)
        used.add(local)
      }
    }
    expect([...used].sort()).toEqual([...LOCAL_TOOL_NAMES].sort())
  })

  it('页面 URL 全部落在 /apps/economy 命名空间，只有两个详情页带参数', () => {
    for (const name of PAGE_ORDER) {
      expect(PAGE_URLS[name].startsWith('/apps/economy')).toBe(true)
    }
    const parameterized = PAGE_ORDER.filter(name => PAGE_URLS[name].includes(':'))
    expect(parameterized).toEqual(['quest', 'asset'])
    expect(PAGE_URLS.home).toBe('/apps/economy/')
    expect(APP_DEFINITION.id).toBe(APP_ID)
  })
})
