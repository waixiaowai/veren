/**
 * The person-namespace isolation rows: two persons under one profession must
 * act on disjoint notebooks, while the bare legacy preset id keeps resolving
 * into the `preset:` namespace.
 * 人命名空间的隔离行：同一职业下的两个人必须作用于互不相交的记事本，而历史的裸
 * preset id 继续解析进 `preset:` 命名空间。
 */

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import * as Storage from '@deepseek-ai/dsh-storage'
import * as StorageJson from '@deepseek-ai/dsh-storage-json'
import * as StorageDomain from '@deepseek-ai/dsh-storage-domain'
import NotebookService, {
  buildNotebookListDefinition, buildNotebookWriteDefinition, Config,
} from '../src/index.ts'
import { PERSON_OWNER_PREFIX, resolveOwner } from '../src/owner.ts'

/** The roots one spec's temp storage lives under, removed after the spec. 每条用例的临时存储根，用后删除。 */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** One temporary storage root. 一个临时存储根。 */
function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'notebook-person-'))
  roots.push(root)
  return root
}

/**
 * Boot the service with the two builder products the isolation rows need, and
 * expose an owner-override execution face so a test can act as one person.
 * 启动服务（只构建隔离行需要的构建器），并暴露可覆盖归属的执行面，让用例能以
 * 某个人的身份操作。
 */
async function boot(): Promise<{
  run: (tool: string, args: unknown, owner: string) => Promise<unknown>
}> {
  const ctx = new Context()
  ctx.provide('tools', { register: () => () => undefined })
  ctx.provide('agentPresets', {
    list: async () => [{ id: 'standard' }],
    composedPreset: (agentContext: { preset?: string }) => agentContext.preset,
  })
  await ctx.plugin(Storage.default)
  await ctx.plugin(StorageJson, { root: tempRoot() })
  await ctx.plugin(StorageDomain, { backend: 'json' })
  await ctx.plugin(NotebookService, Config({ globalTools: { enabled: false } }))
  const port = ctx.notebook.toolsPort()
  const definitions = new Map<string, ToolDefinition>([
    ['list_notes', buildNotebookListDefinition(ctx, () => port)],
    ['write_note', buildNotebookWriteDefinition(ctx, () => port)],
  ])
  return {
    run: async (tool, args, owner) => {
      const definition = definitions.get(tool)
      if (definition === undefined) throw new Error(`tool not built: ${tool}`)
      return await (definition as unknown as {
        execute: (args: Record<string, unknown>, exec: { agent: unknown }) => Promise<unknown>
      }).execute(args as Record<string, unknown>, {
        agent: {
          // 替身 agent：ctx.get 提供 agent-person 的 personOf，锁定本次调用的归属。
          // stub agent: ctx.get serves agent-person's personOf, pinning this call's owner.
          ctx: {
            get: (name: string) => name === 'agent-person'
              ? { personOf: async () => ({ id: owner.slice(PERSON_OWNER_PREFIX.length) }) }
              : undefined,
          },
          session: { header: { agentPreset: 'standard' } },
        },
      })
    },
  }
}

describe('person-namespace isolation | 人命名空间隔离', () => {
  it('two persons on one profession act on disjoint notebooks | 同一职业的两个人作用于互不相交的记事本', async () => {
    const h = await boot()
    try {
      await h.run('write_note', { title: 'Ada card', body: 'ada only' }, `${PERSON_OWNER_PREFIX}agent_ada`)
      await h.run('write_note', { title: 'Grace card', body: 'grace only' }, `${PERSON_OWNER_PREFIX}agent_grace`)

      const ada = await h.run('list_notes', {}, `${PERSON_OWNER_PREFIX}agent_ada`) as { notes: { title: string }[] }
      const grace = await h.run('list_notes', {}, `${PERSON_OWNER_PREFIX}agent_grace`) as { notes: { title: string }[] }
      expect(ada.notes.map(row => row.title)).toEqual(['Ada card'])
      expect(grace.notes.map(row => row.title)).toEqual(['Grace card'])
    } finally { /* storage roots are removed by afterEach 存储根由 afterEach 删除 */ }
  })

  it('a bare legacy preset id resolves into the preset namespace | 裸历史 preset id 解析进 preset 命名空间', () => {
    expect(resolveOwner('standard')).toBe('preset:standard')
    expect(resolveOwner('person:agent_ada')).toBe('person:agent_ada')
    expect(resolveOwner('preset:standard')).toBe('preset:standard')
  })
})
