/**
 * Package capture: read one published plugin version out of the host profile, copy its
 * manifest and build output into an immutable snapshot directory, and hash every byte.
 * The scan and the copy are separate steps so a caller can compare the source's content
 * hash with the stored one *before* overwriting anything.
 *
 * 包抓取：从宿主 profile 读出一个已发布插件版本，把清单与构建产物拷进不可变快照目录，并对每个字节求哈希。
 * 扫描与拷贝是两步，因此调用方可以在覆盖任何东西**之前**把源的内容哈希与已存哈希比对。
 *
 * @module @veren/game-character/plugin-snapshot-capture
 */

import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, realpath, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { contentHashOf, type PackageFileFact, type PackageSnapshot } from '@veren/game-domain'
import { refuse } from './errors.ts'

/** How one capture resolves its source and where it copies. 一次抓取如何解析源、拷贝到哪里。 */
export interface SnapshotCaptureSettings {
  /** The host profile base URL (the character plugin's context base). 宿主 profile 基址（角色插件的上下文基址）。 */
  readonly baseUrl?: string
  /** The absolute snapshot root directory. 快照根目录绝对路径。 */
  readonly snapshotDir: string
  readonly now: () => number
}

/** One scanned package before it is copied: facts, dependency map and the entry path. 待拷贝的一次包扫描：文件事实、依赖映射与入口路径。 */
export interface ScannedPackage {
  readonly offerName: string
  readonly version: string
  readonly packageRoot: string
  readonly files: readonly PackageFileFact[]
  readonly dependencies: Readonly<Record<string, string>>
  /** The entry module path relative to the package root, with `/` separators. 相对包根的入口模块路径，用 `/` 分隔。 */
  readonly entryRelative: string
  readonly contentHash: string
}

/** The capture port the snapshot store consumes; tests replace it. 快照存储消费的抓取端口；测试可替换。 */
export interface SnapshotCapture {
  capture(offer: string, version: string): Promise<PackageSnapshot>
}

/** The capture steps the store needs: scan the source, materialize a scan and ensure its module root. 存储需要的抓取步骤：扫描源、落盘扫描结果并确保其模块根。 */
export interface SnapshotSource {
  scan(offer: string, version: string): Promise<ScannedPackage>
  materialize(scan: ScannedPackage): Promise<PackageSnapshot>
  /** Ensure the copy's load-infrastructure `node_modules` makes its bare imports resolvable. 确保副本的加载基础设施 `node_modules` 让其裸 import 可解析。 */
  ensureModuleRoot(rootDir: string, dependencies: readonly string[], dependencySource: string): Promise<void>
}

/** The parts of a package manifest this module reads. 本模块读取的包清单字段。 */
interface PackageManifest {
  readonly name?: string
  readonly version?: string
  readonly main?: string
  readonly exports?: string | Readonly<Record<string, string | ExportEntry>>
  readonly dependencies?: Readonly<Record<string, string>>
  readonly peerDependencies?: Readonly<Record<string, string>>
}

/** The conditional export entry shape Node accepts under `exports['.']`. Node 在 `exports['.']` 下接受的带条件导出形状。 */
interface ExportEntry {
  readonly import?: string
  readonly default?: string
  readonly require?: string
}

/** Capture one package version end to end: scan the source, then copy it. 端到端抓取一个包版本：先扫描源，再拷贝。 */
export async function capturePackage(
  settings: SnapshotCaptureSettings, offer: string, version: string,
): Promise<PackageSnapshot> {
  return await materialize(settings, await scanPackage(settings, offer, version))
}

/**
 * Scan a package version without copying: resolve its manifest, validate the name and
 * version, hash every tracked source file and resolve its entry.
 * 不拷贝地扫描一个包版本：解析清单、校验名称与版本、哈希每个被跟踪的源文件并解析入口。
 * @param settings - capture settings (source base and clock).
 * @param offer - the package name the version belongs to.
 * @param version - the exact version to capture.
 * @returns the scanned facts, ready for {@link materialize}.
 */
export async function scanPackage(
  settings: SnapshotCaptureSettings, offer: string, version: string,
): Promise<ScannedPackage> {
  const manifestPath = manifestPathOf(settings, offer)
  const manifest = await manifestOf(manifestPath, offer, version)
  const packageRoot = await realPathOf(dirname(manifestPath))
  const paths = await collectFiles(packageRoot)
  const files = await factsOfFiles(packageRoot, paths)
  return {
    offerName: offer, version, packageRoot, files,
    dependencies: dependenciesOf(manifest),
    entryRelative: entryRelativeOf(manifest, paths, offer, version),
    contentHash: contentHashOf(files),
  }
}

/** The real path of a directory (a link-installed package resolves to its workspace home). 目录的真实路径（link 安装的包会解析到其工作区家目录）。 */
async function realPathOf(path: string): Promise<string> {
  return await realpath(path).catch(() => path)
}

/** Copy one scanned package into its snapshot directory and return its snapshot. 把一个已扫描包拷进快照目录并返回其快照。 */
export async function materialize(settings: SnapshotCaptureSettings, scan: ScannedPackage): Promise<PackageSnapshot> {
  const rootDir = resolve(settings.snapshotDir, scan.offerName, scan.version)
  await mkdir(rootDir, { recursive: true })
  const files: PackageFileFact[] = []
  for (const file of scan.files) files.push(await copyAndHash(scan.packageRoot, rootDir, file.path))
  const contentHash = contentHashOf(files)
  if (contentHash !== scan.contentHash) {
    throw refuse('GAME_SNAPSHOT_UNAVAILABLE', `${scan.offerName}@${scan.version} changed while it was copied`, {
      offerName: scan.offerName, version: scan.version, reason: 'source-changed',
    })
  }
  return {
    offerName: scan.offerName, version: scan.version, contentHash,
    entryLocator: join(rootDir, ...scan.entryRelative.split('/')),
    rootDir, files, dependencies: scan.dependencies, capturedAt: settings.now(),
  }
}

/** Recompute the file facts of one snapshot copy, for tamper detection. 重算一份快照副本的文件事实，供篡改检测。 */
export async function factsOfSnapshot(snapshot: PackageSnapshot): Promise<readonly PackageFileFact[]> {
  return await factsOfFiles(snapshot.rootDir, snapshot.files.map(file => file.path))
}

/** Resolve a package's manifest path through the host profile's own module resolution. 经宿主 profile 自身的模块解析定位包的清单路径。 */
function manifestPathOf(settings: SnapshotCaptureSettings, offer: string): string {
  const base = settings.baseUrl === undefined ? undefined : localPathOf(settings.baseUrl)
  if (base === undefined) {
    throw refuse('GAME_SNAPSHOT_UNAVAILABLE', `cannot capture ${offer}: this deployment states no host base URL`, {
      offerName: offer, reason: 'host-base-unavailable',
    })
  }
  const anchor = basename(base).includes('.') ? base : join(base, 'package.json')
  const require = createRequire(anchor)
  const direct = tryResolve(require, `${offer}/package.json`)
  if (direct !== undefined) return direct
  /** A restrictive `exports` map hides `./package.json`; the package directory still exists. 限制性的 `exports` 会隐藏 `./package.json`；包目录仍然存在。 */
  for (const root of require.resolve.paths(offer) ?? []) {
    const candidate = join(root, ...offer.split('/'), 'package.json')
    if (existsSync(candidate)) return candidate
  }
  throw refuse('GAME_SNAPSHOT_UNAVAILABLE', `package ${offer} is not resolvable in this host`, {
    offerName: offer, reason: 'package-not-resolvable',
  })
}

/** Resolve one specifier, returning undefined instead of throwing. 解析一个说明符；失败时返回空而不是抛错。 */
function tryResolve(require: NodeRequire, specifier: string): string | undefined {
  try {
    return require.resolve(specifier)
  } catch {
    return undefined
  }
}

/** Read one manifest and require the name and version the request names. 读取清单并要求名称、版本与请求一致。 */
async function manifestOf(path: string, offer: string, version: string): Promise<PackageManifest> {
  const text = await readFile(path, 'utf8').catch(() => undefined)
  if (text === undefined) {
    throw refuse('GAME_SNAPSHOT_UNAVAILABLE', `cannot read the manifest of ${offer}`, { offerName: offer, reason: 'manifest-unreadable' })
  }
  const manifest = parseManifest(text)
  const actualName = typeof manifest.name === 'string' ? manifest.name : ''
  const actualVersion = typeof manifest.version === 'string' ? manifest.version : ''
  if (actualName !== offer) {
    throw refuse('GAME_SNAPSHOT_UNAVAILABLE', `manifest name ${actualName} does not match ${offer}`, {
      offerName: offer, expected: offer, actual: actualName, reason: 'name-mismatch',
    })
  }
  if (actualVersion !== version) {
    throw refuse('GAME_SNAPSHOT_UNAVAILABLE', `package ${offer} is ${actualVersion}, not ${version}`, {
      offerName: offer, expected: version, actual: actualVersion, reason: 'version-mismatch',
    })
  }
  return manifest
}

/** Parse a manifest, refusing malformed JSON instead of guessing. 解析清单；JSON 损坏即拒绝而不是猜。 */
function parseManifest(text: string): PackageManifest {
  try {
    return JSON.parse(text) as PackageManifest
  } catch {
    throw refuse('GAME_SNAPSHOT_UNAVAILABLE', 'package manifest is not valid JSON', { reason: 'manifest-invalid' })
  }
}

/** The tracked file set: the manifest plus every regular file under dist/ and lib/. 被跟踪的文件集合：清单加上 dist/、lib/ 下的每个普通文件。 */
async function collectFiles(packageRoot: string): Promise<readonly string[]> {
  const paths = ['package.json', ...await filesUnder(packageRoot, 'dist'), ...await filesUnder(packageRoot, 'lib')]
  return [...new Set(paths)].sort()
}

/** Every regular file under one package subdirectory, relative to the package root. 包内某子目录下的全部普通文件（相对包根）。 */
async function filesUnder(packageRoot: string, directory: string): Promise<readonly string[]> {
  const absolute = join(packageRoot, directory)
  const entries = await readdir(absolute, { recursive: true, withFileTypes: true }).catch(() => [])
  const paths: string[] = []
  for (const entry of entries) {
    if (!entry.isFile()) continue
    const full = join(entry.parentPath, entry.name)
    paths.push(relative(packageRoot, full).split(sep).join('/'))
  }
  return paths.sort()
}

/** Hash one source file set without copying it. 不拷贝地哈希一份源文件集合。 */
async function factsOfFiles(root: string, paths: readonly string[]): Promise<readonly PackageFileFact[]> {
  const facts: PackageFileFact[] = []
  for (const path of paths) {
    const bytes = await readFile(join(root, ...path.split('/'))).catch(() => undefined)
    if (bytes === undefined) {
      throw refuse('GAME_SNAPSHOT_UNAVAILABLE', `cannot read ${path}`, { path, reason: 'file-unreadable' })
    }
    facts.push({ path, sha256: sha256Of(bytes), bytes: bytes.byteLength })
  }
  return facts
}

/** Copy one file into the snapshot directory and return its fact. 把一个文件拷进快照目录并返回其事实。 */
async function copyAndHash(packageRoot: string, snapshotRoot: string, path: string): Promise<PackageFileFact> {
  const bytes = await readFile(join(packageRoot, ...path.split('/')))
  const target = join(snapshotRoot, ...path.split('/'))
  await mkdir(dirname(target), { recursive: true })
  await writeFile(target, bytes)
  return { path, sha256: sha256Of(bytes), bytes: bytes.byteLength }
}

/** The lowercase hex sha256 of some bytes. 若干字节的小写十六进制 sha256。 */
function sha256Of(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

/** The package's dependencies and peerDependencies, or an empty map when it declares none. 包的 dependencies 与 peerDependencies；未声明时为空映射。 */
function dependenciesOf(manifest: PackageManifest): Readonly<Record<string, string>> {
  return { ...manifest.dependencies ?? {}, ...manifest.peerDependencies ?? {} }
}

/** Resolve the entry module: `exports['.']` first, then `main`, then the conventional files. 解析入口模块：先 `exports['.']`，再 `main`，最后约定文件。 */
function entryRelativeOf(manifest: PackageManifest, paths: readonly string[], offer: string, version: string): string {
  const declared = exportTargetOf(manifest) ?? manifest.main
  const candidates = declared === undefined ? [] : entryCandidates(declared)
  for (const candidate of candidates) {
    const normalized = normalizePath(candidate)
    if (normalized !== undefined && paths.includes(normalized)) return normalized
  }
  throw refuse('GAME_SNAPSHOT_UNAVAILABLE', `package ${offer}@${version} declares no entry inside its snapshot`, {
    offerName: offer, version, declared: declared ?? '', reason: 'entry-missing',
  })
}

/** The `exports['.']` target, when the manifest declares one. 清单声明时的 `exports['.']` 目标。 */
function exportTargetOf(manifest: PackageManifest): string | undefined {
  const exports = manifest.exports
  if (exports === undefined) return undefined
  if (typeof exports === 'string') return exports
  const entry = exports['.']
  if (entry === undefined) return undefined
  if (typeof entry === 'string') return entry
  return entry.import ?? entry.default ?? entry.require
}

/** The path spellings an entry declaration may use, best first. 入口声明可能采用的路径写法，最好的在前。 */
function entryCandidates(declared: string): readonly string[] {
  const base = declared.trim()
  if (base === '') return []
  return [base, `${base}.js`, `${base}.mjs`, `${base}.cjs`, `${base}/index.js`]
}

/** Normalize one declared entry path to a package-relative `/` path, refusing escapes. 把声明的入口路径归一化为相对包的 `/` 路径；逃逸即拒绝。 */
function normalizePath(declared: string): string | undefined {
  const withoutDot = declared.replace(/^\.\//u, '')
  const normalized = withoutDot.split(/[\\/]/u).filter(part => part !== '').join('/')
  if (normalized === '' || normalized.split('/').includes('..') || isAbsolute(withoutDot)) return undefined
  return normalized
}

/** Convert one base URL (or absolute path) to a local path. 把一个基址（或绝对路径）转为本地路径。 */
function localPathOf(baseUrl: string): string | undefined {
  try {
    return fileURLToPath(baseUrl)
  } catch {
    return isAbsolute(baseUrl) ? baseUrl : undefined
  }
}
