/**
 * The notebook tool builders driven directly (the composition face).
 *
 * Builders only produce `defineTool` products, so the specs mount the real
 * storage stack and the real service, build the five definitions against the
 * service's own tools port, and drive `execute` through the minimal face. The
 * owner is resolved from the live Agent on every call and is never a
 * parameter, so the specs prove isolation by calling as two different Agents.
 *
 * 直驱记事本工具构建器（组合面）。
 *
 * 构建器只产出 `defineTool` 产物，因此用例挂载真实存储栈与真实服务，对着服务自己的
 * 工具端口构建五个定义，并经最小执行面驱动 `execute`。归属在每次调用时取自活着的
 * Agent，永远不是参数，因此用例用两个不同的 Agent 调用即可证明隔离。
 */

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { Fiber } from '@deepseek-ai/cordis'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import * as Storage from '@deepseek-ai/dsh-storage'
import * as StorageJson from '@deepseek-ai/dsh-storage-json'
import * as StorageDomain from '@deepseek-ai/dsh-storage-domain'
import NotebookService, {
  buildNotebookDeleteDefinition, buildNotebookFindDefinition, buildNotebookListDefinition,
  buildNotebookReadDefinition, buildNotebookRewriteDefinition, buildNotebookWriteDefinition, Config,
} from '../src/index.ts'
import { AGENT_PERSON_SERVICE } from '@veren/agent-person'
import type { NotebookToolsPort } from '../src/types.ts'
import type { NoteSummary, NoteView } from '../src/types.ts'

/** The builder products in build order, keyed by local name. 按本地名为键、按构建顺序排列的构建产物。 */
const TOOL_NAMES = ['list_notes', 'find_cards', 'read_note', 'write_note', 'rewrite_note', 'delete_note']

/** The roots one spec's temp storage lives under, removed after the spec. 每条用例的临时存储根，测后删除。 */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** One temporary storage root, removed after the spec. 测试结束后删除的一个临时存储根目录。 */
function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'notebook-tools-'))
  roots.push(root)
  return root
}

/** 工具定义的最小执行面（测试只走 execute；方法签名保持双变，宿主 exec 由假实现顶替）。 */
/** The minimal execution face of a tool definition (tests drive execute only; the method signature stays bivariant, a fake stands in for the host exec). */
interface RegisteredTool {
  execute: (args: Record<string, unknown>, exec: { agent?: unknown }) => Promise<unknown>
}

/** 测试只走 execute：收窄到最小执行面（唯一的断言点，宿主 exec 由假对象顶替）。 */
/** Tests drive execute only: narrow to the minimal face (the single assertion point; an empty object stands in for the host exec). */
function drivable(definition: ToolDefinition): RegisteredTool {
  return definition as unknown as RegisteredTool
}

/**
 * Mount the real storage stack and notebook service, then build the tool
 * definitions against the service's own tools port.
 *
 * `agent-person` is stubbed as the one ownership provider the tool face reads:
 * the stub binds every `sess-<personId>` session to `person:<personId>`, so
 * `execution('ada')` is the agent of the person `ada`. The preset registry is
 * still provided because the domain's owner roster reads it for legacy boxes —
 * no tool ever derives an owner from a preset.
 *
 * 挂载真实存储栈与记事本服务，再对着服务自己的工具端口构建工具定义。
 *
 * `agent-person` 以桩身份充当工具面读取的唯一归属提供者：桩把每个 `sess-<personId>` 会话
 * 绑到 `person:<personId>`，因此 `execution('ada')` 就是人 `ada` 的 agent。预设注册表仍
 * 提供，因为域内的归属名册要读它为历史盒定型——没有任何工具从预设推出归属。
 */
async function mount(): Promise<{
  ctx: Context
  fiber: Fiber
  definitions: Map<string, ToolDefinition>
  run: (tool: string, args: unknown, exec: { agent?: unknown }) => Promise<unknown>
}> {
  const ctx = new Context()
  ctx.provide('tools', { register: () => () => undefined })
  ctx.provide('agentPresets', {
    list: async () => [],
    composedPreset: (agentContext: { preset?: string }) => agentContext?.preset,
  })
  ctx.provide(AGENT_PERSON_SERVICE, {
    list: async () => [],
    personOf: async (sessionId: string) => personOfSession(sessionId),
    ownerOf: async (sessionId: string) => {
      const person = personOfSession(sessionId)
      if (person === null) throw new Error(`no person bound to ${sessionId}`)
      return `person:${person.id}`
    },
  })
  await ctx.plugin(Storage.default)
  await ctx.plugin(StorageJson, { root: tempRoot() })
  await ctx.plugin(StorageDomain, { backend: 'json' })
  const fiber = await ctx.plugin(NotebookService, Config({ globalTools: { enabled: false } }))
  const port = ctx.notebook.toolsPort()
  const definitions = new Map<string, ToolDefinition>([
    ['list_notes', buildNotebookListDefinition(ctx, () => port)],
    ['find_cards', buildNotebookFindDefinition(ctx, () => port)],
    ['read_note', buildNotebookReadDefinition(ctx, () => port)],
    ['write_note', buildNotebookWriteDefinition(ctx, () => port)],
    ['rewrite_note', buildNotebookRewriteDefinition(ctx, () => port)],
    ['delete_note', buildNotebookDeleteDefinition(ctx, () => port)],
  ])
  return {
    ctx,
    fiber,
    definitions,
    run: async (tool, args, exec) => {
      const definition = definitions.get(tool)
      if (definition === undefined) throw new Error(`tool not built: ${tool}`)
      return await drivable(definition).execute(args as Record<string, unknown>, exec)
    },
  }
}

/** The person the stub binds to one session: `sess-<personId>` is that person's session. 桩绑给某会话的人。 */
function personOfSession(sessionId: string): { readonly id: string; readonly name: string } | null {
  if (!sessionId.startsWith(SESSION_PREFIX)) return null
  const id = sessionId.slice(SESSION_PREFIX.length)
  return id === '' ? null : { id, name: id }
}

/** Session-id prefix the stub binds to a person. 桩绑到人的会话 id 前缀。 */
const SESSION_PREFIX = 'sess-'

/**
 * The execution context one tool call carries.
 *
 * `agent` is the live Agent the owner is resolved from: the person the session
 * is bound to. Two calls with two Agents act on two people's notebooks.
 *
 * 一次工具调用携带的执行上下文。`agent` 是解析归属所依据的活 Agent——会话所绑的人。
 * 两个 Agent 的调用作用于两个人的记事本。
 */
function execution(personId: string | undefined): { agent: unknown } {
  return {
    agent: personId === undefined ? undefined : {
      ctx: {},
      session: { header: { id: `${SESSION_PREFIX}${personId}` } },
    },
  }
}

/** The canonical value one tool call returns. 一次工具调用返回的规范值。 */
function toolValue<T>(result: unknown): T {
  return result as T
}

describe('notebook tool builders / 记事本工具构建器', () => {
  it('builds exactly the six page tools under their local names', async () => {
    const { definitions, fiber } = await mount()

    expect([...definitions.keys()]).toEqual(TOOL_NAMES)
    // 全局 notebook_* 名已退役：构建产物的本地名不带旧全局前缀。
    // The global notebook_* names are retired: no local name carries the old global prefix.
    for (const name of TOOL_NAMES) expect(name.startsWith('notebook_')).toBe(false)

    await fiber.dispose()
  })

  it('never exposes an owner argument', async () => {
    const { definitions, fiber } = await mount()

    for (const name of TOOL_NAMES) {
      const parameters = definitions.get(name)?.parameters as {
        properties?: Record<string, unknown>
        required?: readonly string[]
      }
      expect(parameters.properties ?? {}, name).not.toHaveProperty('owner')
    }
    const create = definitions.get('write_note')?.parameters as { required?: readonly string[] }
    expect(create.required).toEqual(expect.arrayContaining(['title', 'body']))
    for (const name of ['read_note', 'rewrite_note', 'delete_note']) {
      const parameters = definitions.get(name)?.parameters as { required?: readonly string[] }
      expect(parameters.required, name).toContain('id')
    }

    await fiber.dispose()
  })

  it('writes, reads, lists, updates, and deletes inside the caller notebook', async () => {
    const { run, fiber } = await mount()
    const exec = execution('ada')

    expect(toolValue<{ notes: NoteSummary[] }>(await run('list_notes', {}, exec)).notes).toEqual([])

    const created = toolValue<{ note: NoteView }>(
      await run('write_note', { title: 'Plan', body: 'first draft' }, exec),
    )
    expect(created.note).toMatchObject({ title: 'Plan', body: 'first draft' })

    const read = toolValue<{ note: NoteView }>(await run('read_note', { id: created.note.id }, exec))
    expect(read.note.body).toBe('first draft')

    const listed = toolValue<{ notes: NoteSummary[] }>(await run('list_notes', {}, exec))
    expect(listed.notes.map(note => note.id)).toEqual([created.note.id])
    expect(listed.notes[0]).not.toHaveProperty('body')

    const updated = toolValue<{ note: NoteView }>(
      await run('rewrite_note', { id: created.note.id, title: 'Plan v2' }, exec),
    )
    expect(updated.note).toMatchObject({ title: 'Plan v2', body: 'first draft' })

    expect(toolValue<{ deleted: boolean }>(await run('delete_note', { id: created.note.id }, exec)).deleted)
      .toBe(true)
    await expect(run('read_note', { id: created.note.id }, exec))
      .rejects.toMatchObject({ name: 'NotebookToolError', code: 'notebook/note-not-found' })

    await fiber.dispose()
  })

  it('keeps two presets notebooks apart even with the other id in hand', async () => {
    const { run, fiber } = await mount()
    const ada = execution('ada')
    const bob = execution('bob')

    const created = toolValue<{ note: NoteView }>(
      await run('write_note', { title: 'Private', body: 'only ada' }, ada),
    )

    expect(toolValue<{ notes: NoteSummary[] }>(await run('list_notes', {}, bob)).notes).toEqual([])
    await expect(run('read_note', { id: created.note.id }, bob))
      .rejects.toMatchObject({ code: 'notebook/note-not-found' })

    await fiber.dispose()
  })

  it('refuses a stale update instead of overwriting a newer edit', async () => {
    const { run, fiber } = await mount()
    const exec = execution('ada')
    const created = toolValue<{ note: NoteView }>(await run('write_note', { title: 'T', body: 'B' }, exec))

    await run('rewrite_note', { id: created.note.id, body: 'newer' }, exec)
    await expect(run('rewrite_note', {
      id: created.note.id,
      body: 'stale',
      expectedUpdatedAt: created.note.updatedAt,
    }, exec)).rejects.toMatchObject({ name: 'NotebookToolError', code: 'notebook/conflict' })

    await fiber.dispose()
  })

  it('refuses every tool when the call has no agent', async () => {
    const { run, fiber } = await mount()
    const args = { id: 'n1', title: 'T', body: 'B', query: 'Q' }

    for (const name of TOOL_NAMES) {
      await expect(run(name, args, execution(undefined)), name)
        .rejects.toMatchObject({ name: 'NotebookToolError', code: 'no_caller' })
    }

    await fiber.dispose()
  })

  it('refuses an empty title with the stable validation code', async () => {
    const { run, fiber } = await mount()

    await expect(run('write_note', { title: '   ', body: 'B' }, execution('ada')))
      .rejects.toMatchObject({ name: 'NotebookToolError', code: 'notebook/title-required' })

    await fiber.dispose()
  })

  it('finds cards by an exact title fragment, newest first (F1)', async () => {
    const { run, fiber } = await mount()
    const exec = execution('ada')
    for (const title of ['缓存命中决定利润', 'Cache warmup', '缓存穿透与雪崩', '无关卡']) {
      await run('write_note', { title, body: `body of ${title}` }, exec)
    }
    const hit = toolValue<{ cards: NoteSummary[] }>(await run('find_cards', { query: '缓存' }, exec)).cards
    expect(hit.map(card => card.title)).toEqual(['缓存穿透与雪崩', '缓存命中决定利润'])
    const lower = toolValue<{ cards: NoteSummary[] }>(await run('find_cards', { query: 'cache' }, exec)).cards
    expect(lower.map(card => card.title)).toEqual([])
    const upper = toolValue<{ cards: NoteSummary[] }>(await run('find_cards', { query: 'Cache' }, exec)).cards
    expect(upper.map(card => card.title)).toEqual(['Cache warmup'])
    const none = toolValue<{ cards: NoteSummary[] }>(await run('find_cards', { query: '不存在的片段' }, exec)).cards
    expect(none).toEqual([])
    await expect(run('find_cards', { query: '   ' }, exec))
      .rejects.toMatchObject({ name: 'NotebookToolError', code: 'notebook/input-invalid' })
    await fiber.dispose()
  })

  it('caps find_cards at the 20-row limit (F1)', async () => {
    const { run, fiber } = await mount()
    const exec = execution('ada')
    for (let index = 0; index < 22; index++) {
      await run('write_note', { title: `寻卡样本 ${String(index).padStart(2, '0')}`, body: 'b' }, exec)
    }
    const hit = toolValue<{ cards: NoteSummary[] }>(await run('find_cards', { query: '寻卡样本' }, exec)).cards
    expect(hit).toHaveLength(20)
    await fiber.dispose()
  })

  it('keeps find_cards inside the caller notebook even with the fragment in hand (F2)', async () => {
    const { run, fiber } = await mount()
    await run('write_note', { title: 'ada 专属验收卡', body: 'b' }, execution('ada'))
    const asAda = toolValue<{ cards: NoteSummary[] }>(
      await run('find_cards', { query: '验收卡' }, execution('ada')),
    ).cards
    expect(asAda.map(card => card.title)).toEqual(['ada 专属验收卡'])
    const asGraham = toolValue<{ cards: NoteSummary[] }>(
      await run('find_cards', { query: '验收卡' }, execution('graham')),
    ).cards
    expect(asGraham).toEqual([])
    await fiber.dispose()
  })

  it('translates a foreign-instance notebook refusal by structure, not instanceof', async () => {
    // A second package instance (a nested node_modules copy) throws a
    // structurally identical error whose class identity differs, so an
    // instanceof check is falsely false and the refusal flattened into the
    // generic internal text. The stub port throws exactly that shape: the
    // structural marker and the code, from a different class.
    // 第二份包实例（嵌套 node_modules 副本）抛出结构相同而类身份不同的错误，
    // instanceof 因此假阴，拒绝被压成通用文案。桩端口抛的正是该形状：同结构
    // 标记同码，来自另一个类。
    class ForeignRealmNotebookError extends Error {
      override name = 'RemoteError'
      readonly isDSHRemoteError = true as const
      constructor(readonly code: 'notebook/link-unresolved', message: string) {
        super(message)
      }
    }

    const { ctx, fiber } = await mount()
    const foreignPort: NotebookToolsPort = {
      ...ctx.notebook.toolsPort(),
      create: async () => { throw new ForeignRealmNotebookError('notebook/link-unresolved', 'these link targets have no card in this notebook: [[missing target]].') },
    }
    const definition = drivable(buildNotebookWriteDefinition(ctx, () => foreignPort))

    await expect(definition.execute({ title: 'rc1·跨实例拒绝', body: '正文' }, execution('ada')))
      .rejects.toMatchObject({ name: 'NotebookToolError', code: 'notebook/link-unresolved' })

    await fiber.dispose()
  })
})
