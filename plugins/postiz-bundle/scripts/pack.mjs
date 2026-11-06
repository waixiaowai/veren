/**
 * Pack the postiz stack into local tarballs for installation into a DSH
 * profile, rewriting every member's dependency on another packed member so it
 * points at that sibling tarball instead of the npm registry.
 *
 * Why this exists: the committed manifests stay registry-clean (`workspace:^`),
 * which is what a published package needs. A profile has no workspace of its
 * own to resolve `workspace:^` against, so the throwaway tarball — not a source
 * file — is rewritten to a `file:` entry before the profile consumes it.
 * Dependencies that already live on the registry keep their semver range and
 * resolve from there.
 *
 * `packages/effects` is packed alongside because it is a first-party dependency
 * of the app and is not published yet; a member naming an unpublished registry
 * package would fail the profile install with a 404.
 *
 * This script serves local installation only; nothing in the shipped package
 * depends on it.
 *
 * 把 postiz 技术栈打成可装进 DSH profile 的本地 tarball：凡成员依赖到另一个被
 * 打包的成员，就改写为指向该兄弟 tarball，而不是 npm registry。
 *
 * 提交进仓库的清单保持 registry 干净（`workspace:^`），这是已发布包所需要的。profile
 * 自己没有工作区可供解析 `workspace:^`，因此在 profile 消费之前把 tarball——一次性
 * 产物，不是源文件——改写为 `file:` 条目。已经在 registry 上的依赖保留 semver 区间，
 * 从 registry 解析。
 *
 * `packages/effects` 一并打包：它是本应用的第一方依赖且尚未发布，成员若点名一个
 * 未发布的 registry 包，profile 安装会以 404 失败。
 *
 * 本脚本只服务于本地安装；随包交付的内容不依赖它。
 *
 * Usage: node plugins/postiz-bundle/scripts/pack.mjs [destination]
 * @module @veren/postiz-bundle/pack
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const bundleRoot = resolve(here, '..')
const repoRoot = resolve(bundleRoot, '..', '..')
const destination = resolve(process.argv[2] ?? join(bundleRoot, 'tarballs'))

/**
 * 参与本次打包的包（相对仓库根）：先第一方依赖，再应用，最后组合包。
 * The packages packed here (relative to the repo root): first-party deps
 * first, then the app, then the bundle.
 */
const PACKAGES = ['packages/effects', 'plugins/postiz', 'plugins/postiz-ui', 'plugins/postiz-bundle']

/** GNU tar on Windows needs `--force-local` for drive-letter paths; System32's bsdtar rejects it. */
function supportsForceLocal() {
  try {
    execFileSync('tar', ['--force-local', '--version'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

const tarFlags = process.platform === 'win32' && supportsForceLocal() ? ['--force-local'] : []
/** tar 只认正斜杠路径 / tar only accepts forward-slash paths */
const toTarPath = (value) => value.replaceAll('\\', '/')

/** 读一个包的清单 / reads one package's manifest */
function manifestOf(packageRoot) {
  return JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8'))
}

/** tarball 文件名（与 pnpm pack 一致）/ the tarball file name (same as pnpm pack) */
function tarballNameOf(name, version) {
  return `${name.replace('@', '').replace('/', '-')}-${version}.tgz`
}

/**
 * 把一个 tarball 里指向"同目录已有 tarball"的依赖改写为 `file:` 条目并重打。
 * Rewrites the deps of one tarball that point at a tarball already packed in
 * the destination, then repacks it. Returns how many entries were rewritten.
 */
function rewriteTarball(path, packedTarballs) {
  const work = mkdtempSync(join(tmpdir(), 'postiz-pack-'))
  try {
    mkdirSync(join(work, 'package'), { recursive: true })
    execFileSync('tar', [...tarFlags, '-xzf', toTarPath(path), '-C', toTarPath(work)], { stdio: 'inherit' })
    const manifestPath = join(work, 'package', 'package.json')
    const packaged = JSON.parse(readFileSync(manifestPath, 'utf8'))
    let rewritten = 0
    for (const [name, tarball] of packedTarballs) {
      if (packaged.dependencies?.[name] === undefined) continue
      packaged.dependencies[name] = `file:${toTarPath(tarball)}`
      rewritten += 1
    }
    if (rewritten === 0) return 0
    packaged.comment_dependencies = 'Rewritten by scripts/pack.mjs for local tarball installation; '
      + 'the committed manifest declares workspace ranges.'
    writeFileSync(manifestPath, `${JSON.stringify(packaged, undefined, 2)}\n`)
    rmSync(path)
    execFileSync('tar', [...tarFlags, '-czf', toTarPath(path), '-C', toTarPath(work), 'package'], { stdio: 'inherit' })
    return rewritten
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

/**
 * 打一个包（prepack 会先构建），返回它的 tarball 路径。
 * Packs one package (prepack builds first) and returns its tarball path.
 */
function pack(packageRoot) {
  const manifest = manifestOf(packageRoot)
  const name = tarballNameOf(manifest.name, manifest.version)
  execFileSync('pnpm', ['--dir', packageRoot, 'pack', '--pack-destination', destination], { stdio: 'inherit', shell: true })
  return join(destination, name)
}

mkdirSync(destination, { recursive: true })
/** 先打全部包，再统一改写依赖并重打（改写要看到全部 tarball）/
 * pack everything first, then rewrite deps against the complete set and repack */
const packedTarballs = new Map()
for (const packageRoot of PACKAGES) {
  const manifest = manifestOf(join(repoRoot, packageRoot))
  packedTarballs.set(manifest.name, pack(join(repoRoot, packageRoot)))
}
let rewritten = 0
for (const tarball of packedTarballs.values()) rewritten += rewriteTarball(tarball, packedTarballs)
process.stdout.write(`packed ${String(packedTarballs.size)} tarball(s) into ${destination}`
  + ` (rewrote ${String(rewritten)} dependency entr(ies) to file:)\n`)
