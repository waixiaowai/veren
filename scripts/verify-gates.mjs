/**
 * Prove that each gate fails when its defect is present.
 *
 * Every check in this repository was born with a bug in it — the page-props check matched a
 * declaration instead of a render, the screen-exit check let one component borrow another's button,
 * the command-cast check whitelisted the very shape it was made to catch. Each was found by planting
 * the defect and watching the check stay green. This script does that on purpose and reports which
 * gates still see their own defect.
 *
 * 证明每道门禁在缺陷存在时确实会失败。
 *
 * 这个仓库里每一道检查诞生时都带着一个 bug——页面属性检查匹配了声明而不是渲染、屏出口检查让一个组件借用了另一个的
 * 按钮、命令断言检查把要抓的那个形状放进了白名单。每一个都是靠「种下缺陷、看检查是否仍绿」发现的。本脚本故意做这件事，
 * 并报告哪些门禁仍然看得见自己的缺陷。
 *
 * Usage: node scripts/verify-gates.mjs
 * @module @veren/scripts/verify-gates
 */

import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'

/** One planted defect and the gate that must notice it. 一个种下的缺陷与必须发现它的那道门禁。 */
const PLANTS = [
  {
    name: 'screen-exits',
    file: 'plugins/forum-ui/src/client/pages.tsx',
    from: /^ {6}\{props\.onBack === undefined \? null : <BackLink .*\}$/m,
    to: '',
    gate: 'scripts/check-screen-exits.mjs',
  },
  {
    name: 'command-casts',
    file: 'plugins/forum/src/routes.ts',
    from: /input\.principal\?\.memberId \?\? ''/,
    to: "String((input.principal as { id?: string } | null)?.id ?? '')",
    gate: 'scripts/check-command-casts.mjs',
  },
  {
    // The awaited-fetch refusal check moved with the reply write path: the
    // `live.ts` split put every mutating fetch into `live-reply.ts`.
    // 审查「把拒绝当成功」的那处已随回复写入路径迁移：`live.ts` 拆分后所有变更请求都在 `live-reply.ts`。
    name: 'fetch-status',
    file: 'plugins/forum-ui/src/client/live-reply.ts',
    from: /if \(!response\.ok\) \{/,
    to: 'if (false) {',
    gate: 'scripts/check-fetch-status.mjs',
  },
  {
    name: 'function-length',
    file: 'plugins/forum/src/catalog-page.ts',
    from: /export function catalogPageOf<T extends \{ readonly id: string \}>\(ordered: readonly T\[\], query: CatalogQuery\): PageOf<T> \{/,
    // 一个 31 行的函数体：检查只数行数，因此这足够触发它。
    // A 31-line body: the check counts lines, so this is enough to trip it.
    to: [
      'export function catalogPageOf<T extends { readonly id: string }>(ordered: readonly T[], query: CatalogQuery): PageOf<T> {',
      ...Array.from({ length: 27 }, (_, index) => `const pad${String(index + 1)} = ${String(index + 1)}`),
      'void [pad1, pad2, pad3, pad4, pad5, pad6, pad7, pad8, pad9, pad10, pad11, pad12, pad13, pad14]',
      'void [pad15, pad16, pad17, pad18, pad19, pad20, pad21, pad22, pad23, pad24, pad25, pad26, pad27]',
    ].join('\n'),
    gate: 'scripts/check-function-length.mjs',
  },
  {
    name: 'description-claims',
    file: 'plugins/forum-app/src/pages.ts',
    from: /话题管理：分页的话题列表，只读；审核与删除的接口尚未实现。/,
    to: '话题管理：分页的话题列表，审核与删除都以编号为目标。',
    gate: 'scripts/check-description-claims.mjs',
  },
  {
    name: 'dead-exports',
    file: 'plugins/forum-ui/src/client/feed-load.ts',
    from: /export interface LoadOutcome \{/,
    to: 'export const probeOnlyUnused = (): number => 1\n\nexport interface LoadOutcome {',
    gate: 'scripts/check-dead-exports.mjs',
  },
  {
    name: 'write-routes',
    file: 'packages/forum-access/src/member-routes.ts',
    from: /\{ method: 'POST', pattern: '\/api\/user\/messages\/read_all' \},\r?\n/,
    to: '',
    gate: 'plugins/forum-bundle/scripts/check-write-routes.mjs',
  },
  {
    name: 'acceptance-evidence',
    file: 'plugins/forum-bundle/tests/acceptance.spec.ts',
    from: /plugins\/forum\/tests\/identity-switch\.spec\.ts/,
    to: 'plugins/forum/tests/NONEXISTENT.spec.ts',
    gate: 'scripts/check-acceptance-evidence.mjs',
  },
  {
    name: 'theme-tokens',
    file: 'plugins/forum-ui/src/client/tokens.ts',
    from: /background: \{ light: 'oklch\(1 0 0\)', dark: 'oklch\(0\.145 0 0\)' \}/,
    to: "background: { light: 'oklch(1 0 0)', dark: 'oklch(1 0 0)' }",
    gate: 'scripts/check-theme-tokens.mjs',
  },
  {
    name: 'focus-rings',
    file: 'plugins/forum-ui/src/client/styles.ts',
    from: /\.forum-retry:focus-visible[^\n]*\n/,
    to: '',
    gate: 'scripts/check-focus-rings.mjs',
  },
  {
    name: 'four-states',
    file: 'plugins/forum-ui/src/client/composite.tsx',
    from: /role="alert"/,
    to: 'role="status"',
    gate: 'scripts/check-four-states.mjs',
  },
  {
    // The page-props anchor follows the screen switch: `index.tsx` is now only
    // the registration ceremony, and `panel-branches.tsx` is where a screen
    // receives its callbacks.
    // 页面属性锚点跟随屏幕分发：`index.tsx` 现在只剩注册仪式，屏幕接收回调的地方是 `panel-branches.tsx`。
    name: 'page-props',
    file: 'plugins/forum-ui/src/client/panel-branches.tsx',
    from: /^ {6}onOpenInbox=\{live\.onOpenInbox\}\r?\n/m,
    to: '',
    gate: 'scripts/check-page-props.mjs',
  },
]

/**
 * Run a gate and answer whether it passed.
 * @param gate - the gate's path.
 * @returns whether it exited zero.
 */
function gatePasses(gate) {
  try {
    execFileSync(process.execPath, [gate], { encoding: 'utf8', stdio: 'pipe' })
    return true
  } catch {
    return false
  }
}

const results = []
for (const plant of PLANTS) {
  const original = readFileSync(plant.file, 'utf8')
  if (!plant.from.test(original)) {
    results.push({ name: plant.name, verdict: 'PLANT-MISSING' })
    continue
  }
  writeFileSync(plant.file, original.replace(plant.from, plant.to), 'utf8')
  try {
    results.push({ name: plant.name, verdict: gatePasses(plant.gate) ? 'BLIND' : 'SEES' })
  } finally {
    writeFileSync(plant.file, original, 'utf8')
  }
}

for (const result of results) process.stdout.write(`${result.verdict.padEnd(14)} ${result.name}\n`)

const blind = results.filter(result => result.verdict !== 'SEES')
process.stdout.write(`\n${String(results.length - blind.length)} of ${String(results.length)} gates see their own defect\n`)
process.exit(blind.length === 0 ? 0 : 1)
