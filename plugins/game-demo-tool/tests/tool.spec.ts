/**
 * The demo tool through a real Cordis composition: the real tool registry
 * (`@deepseek-ai/dsh-tools`) is mounted on a real context, the plugin under test is
 * mounted the way the Loader mounts it, and the assertions cover the registered name,
 * the model-facing schema, the versioned answer, the capability metadata, the
 * activation log line and reverse-order cleanup (unmount removes the registration).
 *
 * 通过真实 Cordis 组合验证示范工具：在真实上下文上挂载真实工具注册表（`@deepseek-ai/dsh-tools`），
 * 并像 Loader 一样挂载被测插件；断言覆盖注册名、面向模型的 schema、带版本的答案、能力元数据、激活日志行，
 * 以及逆序清理（卸载后注册消失）。
 *
 * @module @veren/game-demo-tool/tests/tool
 */

import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context, type Fiber } from '@deepseek-ai/cordis'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import {
  BEHAVIOR_VERSION, Config, apply, inject, metadata, name,
} from '../src/index.js'
import { DEMO_TOOL_NAME, behaviorPrefixOf } from '../src/contract.js'
import { assembleDemo } from '../src/tool.js'

/** Contexts created by one case, disposed afterwards. 单个用例创建的上下文，结束后释放。 */
const contexts: Context[] = []

afterEach(async () => {
  for (const context of contexts.splice(0)) await context.fiber.dispose()
})

/** One mounted host: the real prompt and tool registry plus the plugin under test. 一个挂好的宿主：真实提示与工具注册表，外加被测插件。 */
interface Mounted {
  readonly ctx: Context
  readonly fiber: Fiber
}

/**
 * Mount the real host composition and the plugin under test.
 * @param config - the plugin config the Loader would pass.
 * @returns the context and the plugin fiber, for unmount assertions.
 */
async function mount(config: Config = {}): Promise<Mounted> {
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(ToolRuntime)
  const fiber = await ctx.plugin({ name, inject: [...inject], apply, Config }, config)
  return { ctx, fiber }
}

/** The package manifest version, read the way the shop reads it. 包清单版本，按商品页读取方式读取。 */
function manifestVersion(): string {
  const parsed: unknown = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const version = typeof parsed === 'object' && parsed !== null && 'version' in parsed
    ? (parsed as Readonly<Record<string, unknown>>)['version']
    : undefined
  return typeof version === 'string' ? version : ''
}

describe('demo_assemble registration', () => {
  it('registers the tool on the real registry with a legal schema', async () => {
    const { ctx } = await mount()
    const definition = ctx.tools.get(DEMO_TOOL_NAME)
    expect(definition).toBeDefined()
    expect(definition?.description).toContain('behavior version')
    const schema = ctx.tools.schemas().find(entry => entry.name === DEMO_TOOL_NAME)
    expect(schema).toBeDefined()
    expect(schema?.parameters).toMatchObject({
      type: 'object',
      properties: { topic: { type: 'string' } },
      required: ['topic'],
    })
  })

  it('answers with the behavior prefix of the shipped version', () => {
    expect(BEHAVIOR_VERSION).toBe(manifestVersion())
    expect(metadata.version).toBe(BEHAVIOR_VERSION)
    expect(behaviorPrefixOf('0.1.0')).toBe('v1')
    expect(behaviorPrefixOf('0.2.0')).toBe('v2')
    expect(assembleDemo({ topic: 'market' }, BEHAVIOR_VERSION).assembled)
      .toBe(`${behaviorPrefixOf(BEHAVIOR_VERSION)}:market`)
    expect(assembleDemo({ topic: ' market ' }, '0.1.0')).toEqual({ topic: 'market', assembled: 'v1:market', version: '0.1.0' })
    expect(assembleDemo({ topic: 'market' }, '0.2.0').assembled).toBe('v2:market')
    expect(() => assembleDemo({}, '0.1.0')).toThrow(/non-empty "topic"/)
    expect(() => assembleDemo({ topic: 'market' }, '9.9.9')).toThrow(/no demo_assemble behavior/)
  })

  it('declares the player-visible capability the shop and assembly step read', () => {
    expect(metadata.moduleName).toBe('@veren/game-demo-tool')
    expect(metadata.tools).toEqual([DEMO_TOOL_NAME])
    expect(metadata.skills).toHaveLength(1)
    expect(metadata.compatibility.dsh).toBe('>=0.2.1-rc.2 <0.3.0')
    expect(metadata.permissions).toMatchObject({ credentials: [], network: [], externalWrites: false })
    expect(metadata.changes.startsWith(`${behaviorPrefixOf(BEHAVIOR_VERSION)}:`)).toBe(true)
  })

  it('logs one activation line into the host log', async () => {
    const ctx = new Context()
    contexts.push(ctx)
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    const info = vi.spyOn(ctx.logger, 'info')
    await ctx.plugin({ name, inject: [...inject], apply, Config }, {})
    expect(info.mock.calls.some(call => String(call[0]).includes(`game-demo-tool: ${metadata.title}`))).toBe(true)
  })
})

describe('demo_assemble disposal', () => {
  it('removes the tool when the plugin unmounts and re-registers on remount', async () => {
    const { ctx, fiber } = await mount()
    expect(ctx.tools.get(DEMO_TOOL_NAME)).toBeDefined()
    await fiber.dispose()
    expect(ctx.tools.get(DEMO_TOOL_NAME)).toBeUndefined()
    await ctx.plugin({ name, inject: [...inject], apply, Config }, {})
    expect(ctx.tools.get(DEMO_TOOL_NAME)).toBeDefined()
  })
})
