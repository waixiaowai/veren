/**
 * Composition: the real agent-person service and the real notebook service in
 * one Cordis context, proving the ownership wiring end to end.
 *
 * This is the chain that has to be tested rather than read: the notebook resolves
 * a caller's owner through agent-person at tool-call time, so a stub on either
 * side can hide a wire that never fires. Here both sides are real — the person is
 * created through the real service, the binding is written by the real
 * `agent/created` policy path, and the card lands in `person:<id>`.
 *
 * 组合测试：真实 agent-person 服务与真实记事本服务同处一个 Cordis 上下文，端到端证明归属
 * 接线生效。
 *
 * 这条链必须被测试而不是被阅读：记事本在工具调用时经 agent-person 解析归属，所以任何一侧
 * 用桩都可能掩盖一条从未生效的接线。这里两侧都是真的——人经真实服务创建、绑定由真实的
 * `agent/created` 策略路径写入、卡片最终落在 `person:<id>`。
 */

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import * as Storage from '@deepseek-ai/dsh-storage'
import * as StorageJson from '@deepseek-ai/dsh-storage-json'
import * as StorageDomain from '@deepseek-ai/dsh-storage-domain'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import { apply as AgentPersonPlugin, AgentPersonToken } from '@veren/agent-person'
import type { AgentPerson, AgentPersonView } from '@veren/agent-person'
import NotebookService, { buildNotebookListDefinition, buildNotebookWriteDefinition, Config } from '../src/index.ts'

/** Temp storage roots one spec owns, removed afterwards. 每条用例拥有的临时存储根，用后删除。 */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** One temporary storage root. 一个临时存储根。 */
function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'notebook-ownership-composition-'))
  roots.push(root)
  return root
}

/**
 * Mount both real plugins over one storage stack, exactly as a profile composes
 * them.
 * 在同一套存储栈上挂两个真实插件，与 profile 的组合方式一致。
 * @returns the host context and the real agent-person facade. 宿主上下文与真实 agent-person 门面。
 */
async function mountBoth(): Promise<{ ctx: Context; persons: AgentPerson }> {
  const ctx = new Context()
  ctx.provide('tools', { register: () => () => undefined })
  ctx.provide('agentPresets', {
    list: async () => [{ id: 'standard' }],
    composedPreset: () => 'standard',
  })
  await ctx.plugin(Storage.default)
  await ctx.plugin(StorageJson, { root: tempRoot() })
  await ctx.plugin(StorageDomain, { backend: 'json' })
  await ctx.plugin(AgentPersonPlugin, {
    autoBind: true, defaultPerson: undefined, injectStory: false, injectAge: false,
    avatarMaxChars: 2048, storyMaxChars: 4000,
  })
  await ctx.plugin(NotebookService, Config({ globalTools: { enabled: false } }))
  const persons = ctx.get(AgentPersonToken) as AgentPerson | undefined
  if (persons === undefined) throw new Error('the agent-person service did not register')
  return { ctx, persons }
}

/** The execution face one tool call carries: only the live Agent fields the builders read. 一次工具调用携带的执行面。 */
function callFrom(ctx: Context, sessionId: string): { agent: unknown } {
  return { agent: { ctx, session: { header: { id: sessionId } } } }
}

/** Narrow a built definition to the executable face these specs drive. 把构建产物收窄到用例驱动的可执行面。 */
function drivable(definition: ToolDefinition): { execute: (args: Record<string, unknown>, exec: unknown) => Promise<unknown> } {
  return definition as unknown as { execute: (args: Record<string, unknown>, exec: unknown) => Promise<unknown> }
}

describe('notebook + agent-person composition | 记事本与智能体人的组合', () => {
  it('writes into the bound person\u2019s box and never into a preset box', async () => {
    const { ctx, persons } = await mountBoth()
    const ada: AgentPersonView = await persons.create({ name: 'Ada', professions: ['standard'] })
    await persons.bind('sess-ada', ada.id, 'standard')

    const port = ctx.notebook.toolsPort()
    const write = drivable(buildNotebookWriteDefinition(ctx, () => port))
    await write.execute({ title: '组合卡', body: '经真实服务写入' }, callFrom(ctx, 'sess-ada'))
    const list = drivable(buildNotebookListDefinition(ctx, () => port))
    const value = await list.execute({}, callFrom(ctx, 'sess-ada')) as { notes: { title: string }[] }

    expect(value.notes.map(note => note.title)).toEqual(['组合卡'])
    // 归属确实是人：历史职业拼法下没有任何行。/ The owner really is the person: no row under the legacy profession spelling.
    expect(await port.list('preset:standard')).toEqual([])
    expect(await port.list('standard')).toEqual([])
    expect((await port.list(`person:${ada.id}`)).map(row => row.title)).toEqual(['组合卡'])
  })

  it('refuses a session that no person is bound to, with the notebook\u2019s own code', async () => {
    const { ctx, persons } = await mountBoth()
    await persons.create({ name: 'Ada', professions: ['standard'] })
    const port = ctx.notebook.toolsPort()
    const write = drivable(buildNotebookWriteDefinition(ctx, () => port))

    // 未绑人的会话：真实服务抛 AGENT_PERSON_UNBOUND，工具面翻译成 notebook/no_person。
    // / An unbound session: the real service throws AGENT_PERSON_UNBOUND and the tool face translates it.
    await expect(write.execute({ title: '幽灵卡', body: 'x' }, callFrom(ctx, 'sess-unbound'))).rejects
      .toMatchObject({ code: 'notebook/no_person' })
    expect(await port.list('preset:standard')).toEqual([])
  })
})
