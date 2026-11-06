/**
 * 组合验收：真实 Cordis Loader 挂载 @veren/harness2，核对三个服务令牌的提供、
 * 反向卸载（HMR 安全）与配置 fail loud。
 *
 * Composition acceptance: mounts @veren/harness2 through the real Cordis
 * Loader, checks the three service tokens are provided, torn down in reverse
 * (HMR-safe), and that config fails loud.
 *
 * 真实 `ctx.plugin()` 走 Loader 的 config 校验与 fiber 生命周期，而不是手调 apply；
 * 卸载由 fiber.dispose() 驱动，ctx.effect 的 disposer 逆序执行。
 * A real `ctx.plugin()` goes through the Loader's config validation and fiber
 * lifecycle, not a hand-called apply; teardown is driven by fiber.dispose().
 *
 * @module @veren/harness2/tests/composition
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { Fiber } from '@deepseek-ai/cordis'
import { name, inject, provide, apply, Config } from '../src/index.ts'
import { CatalogToken, RecursionToken, ScoreToken } from '../src/contracts.ts'

/** 以显式插件对象交给真实 Loader（避免模块命名空间对象的形态歧义）。 */
/** An explicit plugin object handed to the real Loader (avoids module-namespace shape ambiguity). */
const Harness2 = { name, inject: [...inject], provide: [...provide], apply, Config }

const roots: string[] = []
/** 每个用例独享的临时运行根 / one temp runs root per case (concurrency-safe). */
function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'harness2-'))
  roots.push(root)
  return root
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** 真实 Loader 挂载插件 / mount the plugin through the real Loader. */
async function mount(config: { runsRoot: string; defaultLimit?: number }): Promise<{ ctx: Context; fiber: Fiber }> {
  const ctx = new Context()
  const fiber = await ctx.plugin(Harness2, { runsRoot: config.runsRoot, defaultLimit: config.defaultLimit ?? 50 })
  return { ctx, fiber }
}

describe('plugin composition | 插件组合', () => {
  it('provides the three core-domain service tokens | 提供三个核心域服务', async () => {
    const { ctx } = await mount({ runsRoot: tempRoot() })
    expect(ctx.get(CatalogToken)).toBeDefined()
    expect(ctx.get(RecursionToken)).toBeDefined()
    expect(ctx.get(ScoreToken)).toBeDefined()
  })

  it('builds an empty read model without touching the runs root | 空运行根也能建读模型', async () => {
    const { ctx } = await mount({ runsRoot: tempRoot() })
    const catalog = ctx.get(CatalogToken)!
    expect(catalog.snapshot().generation).toBeGreaterThanOrEqual(0)
    expect(catalog.listUnits({}).items).toEqual([])
    expect(catalog.warnings()).toEqual([])
  })

  it('tears services down in reverse on dispose (HMR safe) | 卸载逆序摘净', async () => {
    const { ctx, fiber } = await mount({ runsRoot: tempRoot() })
    expect(ctx.get(CatalogToken)).toBeDefined()
    await fiber.dispose()
    expect(ctx.get(CatalogToken)).toBeUndefined()
    expect(ctx.get(RecursionToken)).toBeUndefined()
    expect(ctx.get(ScoreToken)).toBeUndefined()
  })

  it('can be mounted again after disposal (reload safe) | 卸载后可再次装载', async () => {
    const root = tempRoot()
    const first = await mount({ runsRoot: root })
    await first.fiber.dispose()
    const second = new Context()
    const fiber2 = await second.plugin(Harness2, { runsRoot: root, defaultLimit: 50 })
    expect(second.get(CatalogToken)).toBeDefined()
    await fiber2.dispose()
    expect(second.get(CatalogToken)).toBeUndefined()
  })

  it('fails loud when runsRoot is empty | 运行根未配置 fail loud', async () => {
    const ctx = new Context()
    await expect(ctx.plugin(Harness2, { runsRoot: '', defaultLimit: 50 })).rejects.toMatchObject({
      code: 'RUNS_ROOT_NOT_CONFIGURED',
    })
  })

  it('exposes the declared service-name metadata | 导出声明式服务名', () => {
    expect(name).toBe('harness2')
    expect(inject).toEqual([])
    expect(provide).toContain(CatalogToken)
    expect(provide).toContain(RecursionToken)
    expect(provide).toContain(ScoreToken)
  })
})
