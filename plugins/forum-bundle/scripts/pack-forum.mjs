/**
 * Pack the forum stack into local tarballs for the stable test node.
 *
 * Why tarballs and not path links: `dsh plugin --profile web add <path>` installs a
 * live link, which makes the profile resolve every member from the workspace's own
 * node_modules. That is fine for iteration but it is NOT what a marketplace user
 * gets, so it cannot be the thing we verify. A tarball install exercises the real
 * contract: prepack builds each package's dist/lib, files ships them, and the profile
 * resolves them from its own store with its own pnpm.
 *
 * 把论坛技术栈打包成本地 tarball，供稳定测试节点安装。
 *
 * 为什么用 tarball 而不是路径链接：dsh plugin add <路径> 装的是实时链接，profile 会从工作区自己的 node_modules
 * 解析每个成员。迭代时方便，但**不是**市场用户拿到的东西，因此不能作为验收对象。tarball 安装走的是真实契约：
 * prepack 构建 dist/lib，files 把它们装进包，profile 用自己的 pnpm 从自己的 store 解析。
 *
 * Each package is packed **in place**: its build and prepack run inside the workspace,
 * so `tsconfig.base.json` and the sibling sources resolve exactly as they do in a
 * normal build. The only thing that is rewritten is the throwaway manifest's
 * `workspace:` ranges — every member must point at a tarball this run produced, because
 * a profile has no workspace to resolve a protocol range against.
 *
 * 每个包都**就地**打包：构建与 prepack 在工作区内运行，因此 `tsconfig.base.json` 与兄弟源码的解析和正常构建
 * 完全一致。唯一被改写的是那份一次性清单里的 `workspace:` 范围——每个成员都必须指向本次产出的 tarball，因为
 * profile 没有工作区可以解析协议范围。
 *
 * Usage: node scripts/pack-forum.mjs [outputDir]
 *
 * @module @veren/forum-bundle/pack
 */

import { execFileSync } from 'node:child_process'

/**
 * Run the release gates before anything is packed.
 *
 * `pnpm check` is the same command a person runs before a release; calling it here means the packed
 * artefact and the checked tree cannot disagree.
 * 在打包任何东西之前跑一遍发布门禁。
 *
 * `pnpm check` 就是发布前人工也会跑的那条命令；在这里调用它，意味着打出来的产物与被检查过的树不可能不一致。
 */
function runGates() {
  process.stdout.write('pack-forum: running the release gates first / 先跑发布门禁\n')
  execFileSync('pnpm', ['check'], { cwd: process.cwd(), stdio: 'inherit', shell: process.platform === 'win32' })
}

runGates()
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const repo = resolve(here, '..', '..', '..')
const outputDir = resolve(process.argv[2] ?? join(repo, 'tarballs'))

/** The packages the forum stack needs, in dependency order. */
const PACKAGES = [
  // Shared foundations first: every other member's sibling ranges are pinned to the
  // tarballs produced before it, so a member that is packed early must not depend on
  // one that is packed late.
  // 共享地基先行：每个后续成员的兄弟范围都钉在它之前产出的 tarball 上，因此先打包的成员不能依赖后打包的成员。
  { dir: 'packages/forum-domain', name: '@veren/forum-domain' },
  { dir: 'packages/orm', name: '@veren/orm' },
  { dir: 'packages/auth-core', name: '@veren/auth-core' },
  { dir: 'packages/forum-store', name: '@veren/forum-store' },
  { dir: 'packages/forum-config', name: '@veren/forum-config' },
  { dir: 'packages/forum-access', name: '@veren/forum-access' },
  { dir: 'packages/forum-account', name: '@veren/forum-account' },
  { dir: 'packages/forum-trust', name: '@veren/forum-trust' },
  { dir: 'packages/forum-growth', name: '@veren/forum-growth' },
  { dir: 'packages/forum-publish', name: '@veren/forum-publish' },
  { dir: 'packages/forum-discuss', name: '@veren/forum-discuss' },
  { dir: 'packages/forum-engage', name: '@veren/forum-engage' },
  { dir: 'packages/forum-media', name: '@veren/forum-media' },
  { dir: 'packages/forum-notify', name: '@veren/forum-notify' },
  { dir: 'packages/forum-discover', name: '@veren/forum-discover' },
  { dir: 'packages/forum-console', name: '@veren/forum-console' },
  { dir: 'packages/forum-bootstrap', name: '@veren/forum-bootstrap' },
  { dir: 'packages/forum-http', name: '@veren/forum-http' },
  // The forum now composes the agent-person roster as its author identity, so
  // those rows must be packed too and precede `forum` (its patch depends on
  // @veren/agent-person-bundle, whose own rows are reconciled before the
  // forum's). Packing them here keeps every `workspace:` range pointing at a
  // tarball this run produced instead of a registry version that never existed.
  // 论坛现在把智能体人名册组合进来作为作者身份，因此这些行也必须一起打包、且排在 `forum` 之前（forum 的 patch
  // 依赖 @veren/agent-person-bundle，而它自己的行会先于论坛行被 reconciliation）。在此打包使每个 `workspace:`
  // 范围都指向本次产出的 tarball，而不是指向一个从未存在过的 registry 版本。
  { dir: 'plugins/agent-person', name: '@veren/agent-person' },
  { dir: 'plugins/agent-person-ui', name: '@veren/agent-person-ui' },
  { dir: 'plugins/agent-person-bundle', name: '@veren/agent-person-bundle' },
  { dir: 'plugins/forum', name: '@veren/forum' },
  { dir: 'plugins/forum-app', name: '@veren/forum-app' },
  { dir: 'plugins/forum-ui', name: '@veren/forum-ui' },
  { dir: 'plugins/forum-bundle', name: '@veren/forum-bundle' },
]

/**
 * Run one command, printing it so a failure is reproducible by hand.
 * @param command - the executable.
 * @param args - its arguments.
 * @param cwd - the working directory.
 */
function run(command, args, cwd) {
  process.stdout.write(`> ${command} ${args.join(' ')}\n`)
  execFileSync(command, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' })
}

/**
 * Write one throwaway copy of a manifest whose workspace ranges point at the tarballs
 * this run produces, then pack from a temporary manifest.
 *
 * `pnpm pack` always packs the package in the current directory, so the rewrite has to
 * land on the real manifest and be restored afterwards; the original bytes are kept
 * and written back in a `finally`, so a failed pack cannot leave a pinned manifest
 * behind in the workspace.
 * 写一份一次性清单副本，其 workspace 范围指向本次产出的 tarball，再从临时清单打包。`pnpm pack` 总是打包当前
 * 目录的包，因此改写必须落到真实清单上并在之后还原；原始字节被保留并在 `finally` 里写回，所以失败的打包不会在
 * 工作区里留下一份被钉住的清单。
 * @param packageDir - the package directory to pack.
 * @param tarballs - package name to packed tarball path.
 * @returns the packed tarball path and the package's version.
 */
function packPinned(packageDir, tarballs) {
  const manifestPath = join(packageDir, 'package.json')
  const original = readFileSync(manifestPath, 'utf8')
  const manifest = JSON.parse(original)
  for (const field of ['dependencies', 'peerDependencies', 'devDependencies', 'optionalDependencies']) {
    const block = manifest[field]
    if (block === undefined) continue
    for (const [name, range] of Object.entries(block)) {
      if (typeof range !== 'string' || !range.startsWith('workspace:')) continue
      const tarball = tarballs.get(name)
      // A workspace member the forum stack does not pack (the application framework,
      // which has its own bundle) keeps a real registry range instead.
      // 论坛技术栈未打包的工作区成员（拥有自己组合包的应用框架）保留真实的 registry 范围。
      block[name] = tarball === undefined ? '^2.1.3' : `file:${tarball.replaceAll('\\', '/')}`
    }
  }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
  try {
    run('pnpm', ['pack', '--pack-destination', outputDir], packageDir)
  } finally {
    writeFileSync(manifestPath, original)
  }
  const fileName = `${manifest.name.replace('@', '').replace('/', '-')}-${manifest.version}.tgz`
  return { packed: join(outputDir, fileName), version: manifest.version, name: manifest.name }
}

rmSync(outputDir, { recursive: true, force: true })
mkdirSync(outputDir, { recursive: true })

const packed = []
for (const entry of PACKAGES) {
  packed.push(packPinned(join(repo, entry.dir), new Map(packed.map(item => [item.name, item.packed]))))
}

process.stdout.write(`Packed ${packed.length} packages into ${outputDir}\n`)
for (const file of readdirSync(outputDir).filter(name => name.endsWith('.tgz')).sort()) {
  process.stdout.write(`  ${file}\n`)
}
