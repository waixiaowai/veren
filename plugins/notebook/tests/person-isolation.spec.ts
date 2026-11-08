/**
 * The person-namespace isolation rows: two persons under one profession must
 * act on disjoint notebooks, and the two retired preset spellings are legacy
 * read-only ownership — readable, never written.
 * 人命名空间的隔离行：同一职业下的两个人必须作用于互不相交的记事本，而两种已退役的
 * preset 拼法是历史只读归属——可读、永不写入。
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
import { AGENT_PERSON_SERVICE, AgentPersonError, personOwnerRef } from '@veren/agent-person'
import type { AgentPerson, AgentPersonId } from '@veren/agent-person'
import NotebookService, {
  buildNotebookListDefinition, buildNotebookWriteDefinition, Config,
} from '../src/index.ts'
import { PRESET_OWNER_PREFIX, isLegacyOwner, isPersonOwner } from '../src/owner.ts'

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

/** A person id in the shape agent-person mints. 一个 agent-person 铸出形状的人 id。 */
function personIdOf(name: string): AgentPersonId {
  return `agent_${name}` as AgentPersonId
}

/**
 * A structurally complete agent-person stub bound to one session per person:
 * `ownerOf` returns the canonical ref, an unbound session refuses with the
 * domain's own code.
 * 一个结构完整、按人绑定会话的 agent-person 替身：`ownerOf` 返回规范引用，未绑会话
 * 抛本域自己的错误码。
 */
function personsOf(bindings: ReadonlyMap<string, string>): AgentPerson {
  const bound = (sessionId: string): AgentPersonId => {
    const id = bindings.get(sessionId)
    if (id === undefined) {
      throw new AgentPersonError(AgentPersonError.Code.Unbound, `session ${sessionId} has no bound person`, { sessionId })
    }
    return id as AgentPersonId
  }
  return {
    list: async () => [],
    read: async () => { throw new Error('not used') },
    create: async () => { throw new Error('not used') },
    update: async () => { throw new Error('not used') },
    depart: async () => { throw new Error('not used') },
    restore: async () => { throw new Error('not used') },
    bind: async () => { throw new Error('not used') },
    personOf: async (sessionId) => {
      const id = bindings.get(sessionId)
      return id === undefined ? null : { id: id as AgentPersonId, name: id, professions: ['standard'], primaryProfession: 'standard', createdAt: 0, updatedAt: 0 }
    },
    ownerOf: async (sessionId) => personOwnerRef(bound(sessionId)),
  }
}

/**
 * Boot the service with the two builder products the isolation rows need, and
 * expose an execution face that acts as one session's agent.
 * 启动服务（只构建隔离行需要的构建器），并暴露以某会话 agent 身份操作的执行面。
 */
async function boot(bindings: ReadonlyMap<string, string>): Promise<{
  ctx: Context
  run: (tool: string, args: unknown, sessionId: string) => Promise<unknown>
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
  // 服务在根 ctx 提供；工具执行时从自己的 ctx 读它，与真实宿主同形。
  // The service lives on the root ctx; tools read it from their own ctx, as in a real host.
  ctx.provide(AGENT_PERSON_SERVICE, personsOf(bindings))
  await ctx.plugin(NotebookService, Config({ globalTools: { enabled: false } }))
  const port = ctx.notebook.toolsPort()
  const definitions = new Map<string, ToolDefinition>([
    ['list_notes', buildNotebookListDefinition(ctx, () => port)],
    ['write_note', buildNotebookWriteDefinition(ctx, () => port)],
  ])
  return {
    ctx,
    run: async (tool, args, sessionId) => {
      const definition = definitions.get(tool)
      if (definition === undefined) throw new Error(`tool not built: ${tool}`)
      return await (definition as unknown as {
        execute: (args: Record<string, unknown>, exec: { agent: unknown }) => Promise<unknown>
      }).execute(args as Record<string, unknown>, {
        agent: { ctx, session: { header: { id: sessionId, agentPreset: 'standard' } } },
      })
    },
  }
}

describe('person-namespace isolation | 人命名空间隔离', () => {
  it('two persons on one profession act on disjoint notebooks | 同一职业的两个人作用于互不相交的记事本', async () => {
    const bindings = new Map([
      ['sess-ada', personIdOf('ada')],
      ['sess-grace', personIdOf('grace')],
    ])
    const h = await boot(bindings)
    try {
      await h.run('write_note', { title: 'Ada card', body: 'ada only' }, 'sess-ada')
      await h.run('write_note', { title: 'Grace card', body: 'grace only' }, 'sess-grace')

      const ada = await h.run('list_notes', {}, 'sess-ada') as { notes: { title: string }[] }
      const grace = await h.run('list_notes', {}, 'sess-grace') as { notes: { title: string }[] }
      expect(ada.notes.map(row => row.title)).toEqual(['Ada card'])
      expect(grace.notes.map(row => row.title)).toEqual(['Grace card'])
    } finally { await h.ctx.fiber.dispose() }
  })

  it('a session with no bound person is refused, never degraded to the preset | 未绑人的会话被拒，绝不降级为预设', async () => {
    const h = await boot(new Map())
    try {
      await expect(h.run('list_notes', {}, 'sess-unbound'))
        .rejects.toMatchObject({ name: 'NotebookToolError', code: 'notebook/no_person' })
    } finally { await h.ctx.fiber.dispose() }
  })

  it('classifies person owners as writable and both preset spellings as legacy | 人归属可写、两种 preset 拼法为历史', () => {
    expect(isPersonOwner('person:agent_ada')).toBe(true)
    expect(isPersonOwner(`${PRESET_OWNER_PREFIX}standard`)).toBe(false)
    expect(isPersonOwner('standard')).toBe(false)

    expect(isLegacyOwner(`${PRESET_OWNER_PREFIX}standard`)).toBe(true)
    expect(isLegacyOwner('standard')).toBe(true)
    expect(isLegacyOwner('person:agent_ada')).toBe(false)
  })
})
