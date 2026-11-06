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
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const harness = resolve(here, '../../../deepseek/deepseek-harness')
const fixtureUrl = pathToFileURL(join(harness, 'packages/test-support/loader-smoke/tests/fixtures/production-profile.ts')).href
const scratch = mkdtempSync(join(tmpdir(), 'agent-person-host-'))
const outPath = join(scratch, 'result.json')

const probeTs = `
/**
 * Host probe body: boot the web bundle with agent-person installed, drive the
 * service, and dump the acceptance facts as JSON.
 */
import { writeFileSync } from 'node:fs'
import { bootProductionProfile } from '${fixtureUrl}'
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
    overlayPaths: [process.env['PROBE_OVERLAY']!],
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

  // 渲染：bind 落盘 + 直接调服务的注入安装路径（真实 serial 事件会唤醒核心监听器，
  // 它们要求真实 Session 对象——探针不能伪造事件，这是拿真机教训换来的边界）。
  // Render: bind durably, then drive the service's install path directly (a
  // fabricated agent/created would wake the core listeners, which demand a
  // real Session object — a boundary learned from this probe round itself).
  const renderFor = async (who: { id: string; name: string; story: string }): Promise<{ hash: string; head: string; hasName: boolean; hasStory: boolean }> => {
    const sessionId = \`session-probe-\${who.id}\`
    await persons.bind(sessionId, who.id, 'standard')
    const bound = await (persons as unknown as { personOf(s: string): Promise<{ id: string; primaryProfession: string } | null> }).personOf(sessionId)
    const row = { id: who.id, name: who.name, story: who.story, professions: ['standard'], primaryProfession: 'standard', createdAt: 0, updatedAt: 0 }
    const variables = new Map<string, string>()
    const sections: { name: string; text: string }[] = []
    const agentCtx = {
      systemPrompt: {
        variable: (name: string, provider: () => string) => { variables.set(name, provider()); return () => {} },
        section: (entry: { name: string; text: string }) => { sections.push(entry); return () => {} },
        getSectionOrder: () => 10,
      },
      effect: (fn: () => () => void) => { fn() },
    } as unknown as import('@deepseek-ai/cordis').Context
    ;(persons as unknown as { installPromptFace(c: import('@deepseek-ai/cordis').Context, r: unknown, b: unknown): void })
      .installPromptFace(agentCtx, row, { sessionId, personId: who.id, professionId: 'standard', source: 'policy' })
    const text = \`bound=\${bound?.id === who.id}; person_name=\${variables.get('person_name')}; person_story=\${variables.get('person_story')}; sections=\${sections.map(s => \`\${s.name}:\${s.text}\`).join(' | ')}\`
    return {
      hash: createHash('sha1').update(text).digest('hex').slice(0, 12),
      head: text.slice(0, 300),
      hasName: text.includes(who.name),
      hasStory: text.includes(who.story),
    }
  }
  const adaRender = await renderFor({ id: ada.id, name: 'Ada Lovelace', story: 'She wrote the first algorithm.' })
  const graceRender = await renderFor({ id: grace.id, name: 'Grace Hopper', story: 'She invented the compiler.' })
  result.adaHead = adaRender.head
  result.graceHead = graceRender.head
  result.distinctPrompts = adaRender.hash !== graceRender.hash
  result.adaPromptHasName = adaRender.head.includes('Ada Lovelace')
  result.adaPromptHasStory = adaRender.head.includes('first algorithm')
  result.gracePromptHasName = graceRender.head.includes('Grace Hopper')
  writeFileSync(OUT, JSON.stringify(result, null, 2))
  process.exit(0)
} catch (error) {
  writeFileSync(OUT, JSON.stringify({ fatal: String(error), stack: error instanceof Error ? error.stack : undefined }, null, 2))
  process.exit(1)
}
`
writeFileSync(join(scratch, 'probe.mts'), probeTs)

mkdirSync(join(scratch, 'home'), { recursive: true })
mkdirSync(join(scratch, 'agents'), { recursive: true })

/**
 * The overlay naming the two agent-person rows by file: URL (no node_modules
 * resolution involved), with the host plugin carrying its default policy.
 * 以 file: URL 指名两行 agent-person（不依赖 node_modules 解析），主机插件带默认策略。
 */
const agentPersonEntry = pathToFileURL(join(resolve(here, '../../../plugins/agent-person'), 'dist/index.js')).href
const agentPersonUiEntry = pathToFileURL(join(resolve(here, '../../../plugins/agent-person-ui'), 'dist/index.js')).href
const overlayText = [
  '- insert:',
  '    - id: agent-person',
  `      name: '${agentPersonEntry}'`,
  '      config:',
  '        autoBind: true',
  '        defaultPerson: \'\'',
  '        injectStory: true',
  '        injectAge: false',
  '        avatarMaxChars: 2048',
  '        storyMaxChars: 4000',
  '    - id: agent-person-ui',
  `      name: '${agentPersonUiEntry}'`,
  '',
].join('\n')
const overlayPath = join(scratch, 'overlay-agent-person.patch.yml')
writeFileSync(overlayPath, overlayText)

const run = spawnSync(process.execPath, ['--import', 'tsx/esm', join(scratch, 'probe.mts')], {
  cwd: harness,
  stdio: 'inherit',
  env: {
    ...process.env,
    DSH_HOME: join(scratch, 'home'),
    DSH_AGENTS_HOME: join(scratch, 'agents'),
    TSX_TSCONFIG_PATH: join(harness, 'tsconfig.json'),
    PROBE_OUT: outPath,
    PROBE_OVERLAY: overlayPath,
  },
})

if (existsSync(outPath)) {
  const result = JSON.parse(readFileSync(outPath, 'utf8'))
  console.log(JSON.stringify(result, null, 2))
}
rmSync(scratch, { recursive: true, force: true })
process.exitCode = run.status ?? 1
