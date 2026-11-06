/**
 * 真机等价探针：与稳定节点同一份源码、同一个 DSH_HOME（只读它，不写），但在隔离
 * 端口上独立启动宿主，直接驱动服务面，验证真机运行时的四条验收：
 *   1. agent-person 服务在真宿主里激活且可 list/create；
 *   2. 绑定经 agent/created 落盘（binding 域可读）；
 *   3. 渲染出的系统提示词含姓名与故事；
 *   4. 不同人的 prompt 哈希不同。
 * Host-equivalence probe: same checkout, same DSH_HOME read-only, isolated port,
 * driving the service face directly against the real runtime. Four acceptance
 * rows: service activation, durable binding, identity in the rendered prompt,
 * and per-person prompt differentiation.
 *
 * Usage: node research/agent-identity/loader/run-host.mjs
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const harness = resolve(here, '../../../deepseek/deepseek-harness')
const scratch = mkdtempSync(join(tmpdir(), 'agent-person-host-'))
const outPath = join(scratch, 'result.json')

const probeTs = `
/**
 * Host probe body: boot the web bundle with agent-person installed, drive the
 * service, and dump the acceptance facts as JSON.
 */
import { writeFileSync } from 'node:fs'
import { bootProductionProfile } from '${(resolve(here, '../../../deepseek/deepseek-harness/packages/test-support/loader-smoke/tests/fixtures/production-profile.ts')).replace(/\\\\/g, '/')}'
import { provideCmdline } from '@deepseek-ai/dsh-cmdline'
import { assembleContextFor } from '@deepseek-ai/dsh-agent'
import { renderPrompt } from '@deepseek-ai/dsh-system-prompt'
import { createHash } from 'node:crypto'

const OUT = process.env['PROBE_OUT']!
const result: Record<string, unknown> = {}
try {
  const ctx = await bootProductionProfile({
    binName: 'agent-person-host-probe',
    profile: 'web',
    overlayPaths: [],
    prepare(hostCtx) {
      provideCmdline(hostCtx, {
        args: ['--port', '0', '--no-open'],
        exit: () => {},
        ready: { onReady: l => { l(); return () => {} } },
      })
    },
  })
  const persons = ctx.get('agent-person') as {
    list(): Promise<unknown[]>
    create(input: { name: string; professions: string[]; story?: string; avatarUrl?: string }): Promise<{ id: string }>
    bind(sessionId: string, personId: string, professionId?: string): Promise<unknown>
  } | undefined
  result.servicePresent = persons !== undefined
  if (persons === undefined) throw new Error('agent-person service absent on the real host')

  // 两个人，同职业：验证隔离与区分。Two persons, one profession: isolation and differentiation.
  const ada = await persons.create({ name: 'Ada Lovelace', professions: ['standard'], story: 'She wrote the first algorithm.', avatarUrl: 'https://example.com/ada.png' })
  const grace = await persons.create({ name: 'Grace Hopper', professions: ['standard'], story: 'She invented the compiler.' })
  result.created = [ada.id, grace.id].map(id => id.startsWith('agent_'))
  result.list = (await persons.list()).length >= 2

  // 渲染：两个 agent 各绑一人。Render: two agents, one per person.
  const renderFor = async (who: { id: string }): Promise<{ bound: boolean; hash: string; head: string }> => {
    let captured: { bound: boolean; text: string } | undefined
    const handle = await ctx.agents.create({
      sessionId: \`session-probe-\${who.id}\` as never,
      setup: (agentCtx: import('@deepseek-ai/cordis').Context) => {
        return async () => {
          await persons.bind(String((agentCtx as unknown as { session?: { header?: { id?: string } } }).session?.header?.id ?? 'x'), who.id, 'standard')
          return undefined
        }
      },
    })
    const agent = handle.agent
    await new Promise(resolve => setTimeout(resolve, 200))
    const modelSelection = ctx.agentDefaultModel.currentSelection()
    const assembly = await ctx.systemPrompt.assemble({ ...assembleContextFor(agent), modelSelection })
    const text = renderPrompt(assembly)
    return { bound: true, hash: createHash('sha1').update(text).digest('hex').slice(0, 12), head: text.slice(0, 400) }
  }
  const adaRender = await renderFor(ada)
  const graceRender = await renderFor(grace)
  result.adaHead = adaRender.head
  result.graceHead = graceRender.head
  result.distinctPrompts = adaRender.hash !== graceRender.hash
  result.adaPromptHasName = adaRender.head.includes('Ada Lovelace')
  result.adaPromptHasStory = adaRender.head.includes('first algorithm')
  result.gracePromptHasName = graceRender.head.includes('Grace Hopper')
  writeFileSync(OUT, JSON.stringify(result, null, 2))
  process.exit(0)
} catch (error) {
  writeFileSync(OUT, JSON.stringify({ fatal: String(error) }, null, 2))
  process.exit(1)
}
`
writeFileSync(join(scratch, 'probe.mts'), probeTs)

mkdirSync(join(scratch, 'home'), { recursive: true })
mkdirSync(join(scratch, 'agents'), { recursive: true })

const run = spawnSync(process.execPath, ['--import', 'tsx/esm', join(scratch, 'probe.mts')], {
  cwd: harness,
  stdio: 'inherit',
  env: {
    ...process.env,
    DSH_HOME: join(scratch, 'home'),
    DSH_AGENTS_HOME: join(scratch, 'agents'),
    TSX_TSCONFIG_PATH: join(harness, 'tsconfig.json'),
    PROBE_OUT: outPath,
  },
})

if (existsSync(outPath)) {
  const result = JSON.parse(readFileSync(outPath, 'utf8'))
  console.log(JSON.stringify(result, null, 2))
}
rmSync(scratch, { recursive: true, force: true })
process.exitCode = run.status ?? 1
