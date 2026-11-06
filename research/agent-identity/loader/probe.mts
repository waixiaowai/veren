/**
 * Read-only host probe: boot the shipped `web` profile (dsh-base + dsh-web-app)
 * through the real Loader from source, then read the real `agentPresets`
 * surface, one rendered system prompt, and composition reference counting.
 * 只读宿主探针：用真实 Loader 从源码起 web profile，读真实 agentPresets 面、
 * 一份渲染出的系统提示词，以及组合体的引用计数诊断。
 */

import { writeFileSync } from 'node:fs'
import { bootProductionProfile } from '../../../deepseek/deepseek-harness/packages/test-support/loader-smoke/tests/fixtures/production-profile.ts'
import { provideCmdline } from '@deepseek-ai/dsh-cmdline'
import { assembleContextFor } from '@deepseek-ai/dsh-agent'
import { renderPrompt, renderContextSnapshot } from '@deepseek-ai/dsh-system-prompt'
import { SessionId } from '@deepseek-ai/dsh-session'

const OUT = process.env['PROBE_OUT'] as string
const OVERLAY = process.env['PROBE_OVERLAY'] as string

const result: Record<string, unknown> = {}
const finished = { value: false }

function fail(error: unknown, stage: string): void {
  result[`error:${stage}`] = error instanceof Error ? `${error.name}: ${error.message}\n${error.stack ?? ''}` : String(error)
}

function flush(): void {
  if (finished.value) return
  finished.value = true
  writeFileSync(OUT, `${JSON.stringify(result, undefined, 2)}\n`)
}

process.on('unhandledRejection', (reason) => { fail(reason, 'unhandledRejection') })
process.on('uncaughtException', (error) => { fail(error, 'uncaughtException'); flush() })

const ctx = await bootProductionProfile({
  binName: 'preset-probe',
  profile: 'web',
  overlayPaths: [OVERLAY],
  prepare(hostCtx) {
    // The web rows read `webStartup`; give the app's own commander program a
    // real invocation on an ephemeral port, and answer the readiness contract.
    // web 行读 webStartup：给 app 自己的 commander 一个真实参数串（端口 0），并应答就绪契约。
    provideCmdline(hostCtx, {
      args: ['--port', '0', '--no-open'],
      exit: () => {},
      ready: {
        onReady: (listener: () => void) => { listener(); return () => {} },
      },
    })
  },
})
result['booted'] = true
const profileContext = ctx.get('profileContext') as
  | { name: string; dir: string; startedBundles: readonly string[]; home: string }
  | undefined
result['profileContext'] = profileContext === undefined ? null : {
  name: profileContext.name,
  dir: profileContext.dir,
  startedBundles: profileContext.startedBundles,
  home: profileContext.home,
}

const presets = ctx.agentPresets

async function readRoster(): Promise<void> {
  result['list'] = await presets.list()
  result['defaultId'] = presets.defaultId
  result['compositionInventory'] = await presets.compositionInventory()
  const ids = (result['list'] as { id: string }[]).map(row => row.id)
  result['ids'] = ids
  const resolve: Record<string, unknown> = {}
  const documents: Record<string, unknown> = {}
  for (const id of ids) {
    try {
      resolve[id] = await presets.resolve(id)
    } catch (error) {
      resolve[id] = { thrown: `${(error as Error).name}: ${(error as Error).message}` }
    }
    try {
      documents[id] = await presets.readDocument(id)
    } catch (error) {
      documents[id] = { thrown: `${(error as Error).name}: ${(error as Error).message}` }
    }
  }
  result['resolve'] = resolve
  result['documents'] = documents
}

/** Assemble and render one agent's prompt exactly as the loop does. */
async function promptOf(agentCtx: Parameters<typeof assembleContextFor>[0]): Promise<Record<string, unknown>> {
  const agent = agentCtx
  // The selection the loop captures for a step: the agent's recorded choice,
  // else the deployment default the base row configures.
  // loop 每步捕获的选择：agent 记录的，否则 base 行配置的部署默认值。
  const modelSelection = agent.model.current() ?? ctx.agentDefaultModel.currentSelection()
  let toolSet: unknown
  let toolSetError: string | undefined
  try {
    toolSet = await ctx.tools.resolve({ agent, modelSelection, signal: new AbortController().signal } as never)
  } catch (error) {
    // An isolated deployment has no web-search endpoint, so one tool cannot
    // answer availability here; the prompt text does not depend on that.
    // 隔离部署没有 web 搜索端点，某个工具无法解析可用性；提示词文本不依赖它。
    toolSetError = `${(error as Error).name}: ${(error as Error).message}`
  }
  const assembly = await ctx.systemPrompt.assemble({
    ...assembleContextFor(agent),
    modelSelection,
    ...toolSet === undefined ? {} : { toolSet },
  } as never)
  const text = renderPrompt(assembly)
  // Two diagnostics for the persona section: which scope key the agent uses, and
  // what happens when the step selection is missing (the loop always supplies it).
  // persona 段的两项诊断：agent 作用域键、以及缺少 step model selection 时的行为。
  let withoutSelection: string
  let withoutSelectionSections: { name: string; text: string }[] | undefined
  const personaRepeats: string[] = []
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const again = await ctx.systemPrompt.assemble({ ...assembleContextFor(agent), modelSelection, ...toolSet === undefined ? {} : { toolSet } } as never)
    personaRepeats.push(again.sections.find(section => section.name === 'deployment:persona-prefix')?.text ?? '<none>')
  }
  const noSelectionRepeats: string[] = []
  const noSelectionPersonaEntries: string[][] = []
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const bare = await ctx.systemPrompt.assemble(assembleContextFor(agent) as never)
      noSelectionPersonaEntries.push(bare.sections
        .filter(section => section.name === 'deployment:persona-prefix')
        .map(section => section.text))
      const persona = bare.sections.find(section => section.name === 'deployment:persona-prefix')?.text ?? '<none>'
      noSelectionRepeats.push(`ok:${persona}`)
      withoutSelectionSections = bare.sections.map(s => ({ name: s.name, text: s.text.slice(0, 120) }))
      withoutSelection = `ok:${renderPrompt(bare).slice(0, 120)}`
    } catch (error) {
      noSelectionRepeats.push(`${(error as Error).name}: ${(error as Error).message}`)
      withoutSelection = `${(error as Error).name}: ${(error as Error).message}`
    }
  }
  return {
    preset: presets.composedPreset(agent.ctx) ?? null,
    modelSelection,
    assembleWithoutModelSelection: withoutSelection,
    assembleWithoutModelSelectionSections: withoutSelectionSections,
    personaRepeatsWithSelection: personaRepeats,
    personaRepeatsWithoutSelection: noSelectionRepeats,
    noSelectionPersonaEntries,
    personaSectionsWithSelection: assembly.sections
      .filter(section => section.name === 'deployment:persona-prefix')
      .map(section => section.text),
    ...toolSetError === undefined ? {} : { toolSetError },
    sections: assembly.sections.map(section => section.name),
    sectionTexts: assembly.sections.map(section => ({ name: section.name, text: section.text.slice(0, 200) })),
    toolCount: assembly.tools.length,
    toolNames: assembly.tools.map(tool => tool.name),
    promptLength: text.length,
    promptHead600: text.slice(0, 600),
    promptTail200: text.slice(-200),
    contextSnapshotHead800: renderContextSnapshot(assembly).slice(0, 800),
  }
}

async function mountTwoAgents(): Promise<void> {
  const target = presets.defaultId
  const handles: Awaited<ReturnType<typeof ctx.agents.create>>[] = []
  for (const tag of ['a', 'b']) {
    handles.push(await ctx.agents.create({
      sessionId: SessionId(`probe-${tag}`),
      setup: async (agentCtx) => { await presets.mount(agentCtx, target) },
    }))
  }
  result['agents'] = handles.map(handle => ({
    sessionId: handle.agent.id,
    composedPreset: presets.composedPreset(handle.agent.ctx) ?? null,
    presetForSession: presets.presetForSession(handle.agent.session),
  }))

  // Reference counting: one preset mounted on two agents must reuse one revision.
  // 引用计数：同一个 preset 挂两个 agent 应复用同一 revision。
  const inspect = (rows: ReturnType<typeof presets.inspectCompositions>) => rows.map(row => ({
    id: row.id, moduleCount: row.modules.length, leakedServices: [...row.leakedServices],
  }))
  result['inspectCompositions.all'] = inspect(presets.inspectCompositions())
  result['inspectCompositions.agentA'] = inspect(presets.inspectCompositions(handles[0]!.agent.ctx))
  result['inspectCompositions.agentB'] = inspect(presets.inspectCompositions(handles[1]!.agent.ctx))

  try {
    result['prompt.defaultPreset'] = await promptOf(handles[0]!.agent)
  } catch (error) {
    fail(error, 'prompt.defaultPreset')
  }

  try {
    const bare = await ctx.agents.create({ sessionId: SessionId('probe-no-preset') })
    result['prompt.noPreset'] = await promptOf(bare.agent)
    await bare.dispose()
  } catch (error) {
    fail(error, 'prompt.noPreset')
  }

  // A second preset on one more agent, for contrast: `minimal` declares a
  // persona with `complete: true`, so its prompt shape is diagnostic.
  // 再挂一个不同 preset 对照：minimal 的 persona 是 complete: true，提示词形态可作判据。
  const other = (result['ids'] as string[]).includes('minimal') ? 'minimal' : undefined
  if (other !== undefined) {
    try {
      const handle = await ctx.agents.create({
        sessionId: SessionId('probe-other'),
        setup: async (agentCtx) => { await presets.mount(agentCtx, other) },
      })
      result['prompt.otherPreset'] = { presetId: other, ...await promptOf(handle.agent) }
      await handle.dispose()
    } catch (error) {
      fail(error, 'prompt.otherPreset')
    }
  }

  for (const handle of handles) await handle.dispose()
}

try {
  await readRoster()
} catch (error) { fail(error, 'roster') }
try {
  await mountTwoAgents()
} catch (error) { fail(error, 'agents') }

flush()
await ctx.fiber.dispose()
process.exit(0)
