/**
 * The ownership contract of the notebook, pinned as behavior: a write is always
 * a person's, an unbound session is refused rather than degraded to a preset,
 * a legacy profession box stays readable and writable-never, and claiming is
 * the one way such a box changes hands.
 *
 * 记事本归属契约的行为级钉死：写入永远属于一个人、未绑人的会话被拒而不是降级到预设、
 * 历史职业盒保持可读且永不可写、认领是这类盒唯一的易手途径。
 */

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { Fiber } from '@deepseek-ai/cordis'
import { z } from 'zod'
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'
import * as Storage from '@deepseek-ai/dsh-storage'
import * as StorageJson from '@deepseek-ai/dsh-storage-json'
import * as StorageDomain from '@deepseek-ai/dsh-storage-domain'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import { AGENT_PERSON_SERVICE } from '@veren/agent-person'
import NotebookService, {
  buildNotebookListDefinition, buildNotebookWriteDefinition, Config, noteKey,
} from '../src/index.ts'
import { NOTEBOOK_DOMAIN_NAME } from '../src/index.ts'

/** Temp storage roots one spec owns, removed afterwards. 每条用例拥有的临时存储根，用后删除。 */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** One temporary storage root. 一个临时存储根。 */
function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'notebook-ownership-'))
  roots.push(root)
  return root
}

/** The two people every spec's roster answers with. 每条用例名册回答的两个人。 */
const PEOPLE = [{ id: 'agent_ada', name: 'Ada' }, { id: 'agent_grace', name: 'Grace' }] as const

/** The legacy owner spelling: what the pre-person contract wrote. 历史归属拼法：人之前的契约所写。 */
const LEGACY = 'preset:standard'

/** One card row in the v1-shaped medium the seed writes. v1 形状介质里的一行卡片。 */
const seedSchema = z.object({
  id: z.string().min(1),
  owner: z.string().min(1),
  title: z.string().min(1),
  body: z.string(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
})

/** The v1-shaped domain the seed opens, so a legacy row exists exactly as shipped. 种子打开的 v1 形状域。 */
const seedDomain = defineDomain({
  name: NOTEBOOK_DOMAIN_NAME,
  version: 1,
  tables: { notes: domainTable<string, z.infer<typeof seedSchema>>(seedSchema) },
})

/**
 * Seed one legacy row exactly as the pre-person contract stored it.
 * 原样种下一行人之前的契约所存的历史行。
 * @param root - the storage root to seed. 待种入的存储根。
 */
async function seedLegacyRow(root: string): Promise<void> {
  const ctx = new Context()
  ctx.provide('tools', { register: () => () => undefined })
  await ctx.plugin(Storage.default)
  await ctx.plugin(StorageJson, { root })
  await ctx.plugin(StorageDomain, { backend: 'json' })
  const domain = await ctx.storageDomain.open(seedDomain)
  await domain.table('notes').put(noteKey(LEGACY, 'legacy-1'), {
    id: 'legacy-1',
    owner: LEGACY,
    title: '余年',
    body: '人之前的契约写的卡片',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  })
  await domain.close()
}

/**
 * Mount the real storage stack and the notebook service over a fresh root, with
 * agent-person stubbed as a named roster.
 * 在全新存储根上挂真实存储栈与记事本服务，agent-person 以具名名册桩顶替。
 * @param people - the roster the stub answers with. 桩回答的名册。
 * @param root - the storage root to mount over. 待挂载的存储根。
 * @returns the host context, the service facade, and the disposer. 宿主上下文、服务门面与卸载器。
 */
async function mount(
  people: readonly { readonly id: string; readonly name: string }[],
  root = tempRoot(),
): Promise<{ ctx: Context; fiber: Fiber }> {
  const ctx = new Context()
  ctx.provide('tools', { register: () => () => undefined })
  ctx.provide('agentPresets', { list: async () => [{ id: 'standard' }], composedPreset: () => undefined })
  ctx.provide(AGENT_PERSON_SERVICE, {
    list: async () => people.map(person => ({ ...person })),
    personOf: async (sessionId: string) => {
      const id = sessionOf(sessionId)
      const found = people.find(person => person.id === id)
      return found === undefined ? null : { ...found }
    },
    ownerOf: async (sessionId: string) => {
      const id = sessionOf(sessionId)
      if (!people.some(person => person.id === id)) throw new Error(`no person bound to ${sessionId}`)
      return `person:${id}`
    },
  })
  await ctx.plugin(Storage.default)
  await ctx.plugin(StorageJson, { root })
  await ctx.plugin(StorageDomain, { backend: 'json' })
  const fiber = await ctx.plugin(NotebookService, Config({ globalTools: { enabled: false } }))
  return { ctx, fiber }
}

/** The person id the stub binds one session to: `sess-<personId>`. 桩把会话绑到的人。 */
function sessionOf(sessionId: string): string {
  return sessionId.startsWith('sess-') ? sessionId.slice('sess-'.length) : ''
}

/** The execution face one tool call carries (only the fields the builders read). 一次工具调用携带的执行面。 */
function executionOf(sessionId: string): { agent: unknown } {
  return { agent: { ctx: {}, session: { header: { id: sessionId } } } }
}

/** Narrow a built definition to the executable face the specs drive. 把构建产物收窄到用例驱动的可执行面。 */
function drivable(definition: ToolDefinition): { execute: (args: Record<string, unknown>, exec: unknown) => Promise<unknown> } {
  return definition as unknown as { execute: (args: Record<string, unknown>, exec: unknown) => Promise<unknown> }
}

describe('notebook ownership contract | 记事本归属契约', () => {
  it('writes only to a person owner and refuses a bare preset id', async () => {
    const { ctx, fiber } = await mount(PEOPLE)
    try {
      const port = ctx.notebook.toolsPort()
      const card = await port.create('person:agent_ada', 'Ada card', 'body')
      expect(card.title).toBe('Ada card')
      // 裸 preset id（历史拼法）：写被拒，错误码点名只读。/ A bare preset id: refused with the read-only code.
      await expect(port.create('standard', 'Preset card', 'body')).rejects
        .toMatchObject({ code: 'notebook/legacy-owner-read-only' })
      expect(await port.list('standard')).toEqual([])
    } finally { await fiber.dispose() }
  })

  it('reads a legacy box that the pre-person contract wrote', async () => {
    const root = tempRoot()
    await seedLegacyRow(root)
    const { ctx, fiber } = await mount(PEOPLE, root)
    try {
      // 存量可读：零迁移的证据。/ Legacy stays readable: the zero-migration evidence.
      const rows = await ctx.notebook.toolsPort().list(LEGACY)
      expect(rows.map(row => row.title)).toEqual(['余年'])
      await expect(ctx.notebook.toolsPort().update(LEGACY, 'legacy-1', { title: 'renamed' })).rejects
        .toMatchObject({ code: 'notebook/legacy-owner-read-only' })
      await expect(ctx.notebook.toolsPort().remove(LEGACY, 'legacy-1')).rejects
        .toMatchObject({ code: 'notebook/legacy-owner-read-only' })
    } finally { await fiber.dispose() }
  })

  it('refuses a tool call whose session has no bound person instead of using the preset', async () => {
    const { ctx, fiber } = await mount(PEOPLE)
    try {
      const port = ctx.notebook.toolsPort()
      const write = drivable(buildNotebookWriteDefinition(ctx, () => port))
      await expect(write.execute({ title: 'Card', body: 'body' }, executionOf('sess-nobody'))).rejects
        .toMatchObject({ code: 'notebook/no_person' })
      expect(await port.list('person:agent_ada')).toEqual([])
    } finally { await fiber.dispose() }
  })

  it('refuses a tool call when the deployment composes no agent-person service', async () => {
    const ctx = new Context()
    ctx.provide('tools', { register: () => () => undefined })
    ctx.provide('agentPresets', { list: async () => [], composedPreset: () => undefined })
    await ctx.plugin(Storage.default)
    await ctx.plugin(StorageJson, { root: tempRoot() })
    await ctx.plugin(StorageDomain, { backend: 'json' })
    const fiber = await ctx.plugin(NotebookService, Config({ globalTools: { enabled: false } }))
    try {
      const port = ctx.notebook.toolsPort()
      const list = drivable(buildNotebookListDefinition(ctx, () => port))
      await expect(list.execute({}, executionOf('sess-ada'))).rejects
        .toMatchObject({ code: 'notebook/no_person' })
    } finally { await fiber.dispose() }
  })

  it('claims a legacy box to a real person and leaves nothing under the old owner', async () => {
    const root = tempRoot()
    await seedLegacyRow(root)
    const { ctx, fiber } = await mount(PEOPLE, root)
    try {
      // 认领到不存在的人：拒绝。/ Claiming into a person who does not exist: refused.
      await expect(ctx.notebook.claimOwner({ from: LEGACY, personId: 'agent_nobody' })).rejects
        .toMatchObject({ code: 'notebook/claim-target-conflict' })
      // 认领已属人的盒：拒绝（认领只针对历史盒）。/ Claiming an already-person box: refused.
      await expect(ctx.notebook.claimOwner({ from: 'person:agent_ada', personId: 'agent_grace' })).rejects
        .toMatchObject({ code: 'notebook/legacy-owner-read-only' })
      // 正常认领：卡片搬到目标人名下，旧归属搬空——存量不丢、零迁移。
      // The real claim: the card moves under the target person and the old owner
      // drains — no card lost, no migration.
      const claimed = await ctx.notebook.claimOwner({ from: LEGACY, personId: 'agent_ada' })
      expect(claimed).toEqual({ moved: 1, owner: 'person:agent_ada' })
      expect((await ctx.notebook.toolsPort().list('person:agent_ada')).map(row => row.title)).toEqual(['余年'])
      expect(await ctx.notebook.toolsPort().list(LEGACY)).toEqual([])
    } finally { await fiber.dispose() }
  })
})
