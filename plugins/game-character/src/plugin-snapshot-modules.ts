/**
 * Snapshot module root: a captured version's own directory has no dependencies, so a
 * module inside it cannot resolve a bare import by walking up. The snapshot therefore
 * carries one load-infrastructure link at `<rootDir>/node_modules` pointing at the host
 * profile's node_modules — the same package graph the profile itself runs with. When the
 * captured package is link-installed (its dependencies live outside the profile, as the
 * stable dev node does for workspace packages), the link becomes a mirror directory that
 * also links those dependencies by name. The module root is outside the hashed file set:
 * the immutable content identity still covers only the published package bytes.
 *
 * 快照模块根：被抓取版本自己的目录没有依赖，里面的模块向上查找解析不了裸 import。因此快照在
 * `<rootDir>/node_modules` 带一条加载基础设施链接，指向宿主 profile 的 node_modules——即 profile 自己运行的同一
 * 份包图。当被抓取包是 link 安装（依赖在 profile 之外，稳定开发节点的工作区包正是如此）时，该链接会变成镜像目录，
 * 并把那些依赖按名链上。模块根不在哈希文件集合内：不可变内容身份仍只覆盖已发布包字节。
 *
 * @module @veren/game-character/plugin-snapshot-modules
 */

import { existsSync } from 'node:fs'
import { lstat, mkdir, readdir, realpath, rm, stat, symlink, unlink } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { refuse } from './errors.ts'

/** The host profile's node_modules directory, resolved from the character plugin's context base. 从角色插件上下文基址解析出的宿主 profile node_modules 目录。 */
export function profileNodeModulesOf(baseUrl: string | undefined): string {
  if (baseUrl === undefined) {
    throw refuse('GAME_SNAPSHOT_UNAVAILABLE', 'cannot link the snapshot module root: this deployment states no host base URL', {
      reason: 'host-base-unavailable',
    })
  }
  const local = localPathOf(baseUrl)
  const profile = basename(local).includes('.') ? dirname(local) : local
  return join(profile, 'node_modules')
}

/**
 * Ensure `<rootDir>/node_modules` makes the snapshot's bare imports resolvable, starting
 * from a link to the host profile's node_modules and falling back to a mirror directory
 * when the captured package's own dependencies live outside that profile.
 * 确保 `<rootDir>/node_modules` 让快照的裸 import 可解析：先链接宿主 profile 的 node_modules；当被抓取包自己的
 * 依赖在 profile 之外时，退化为镜像目录把那些依赖也链上。
 * @param rootDir - the absolute snapshot copy root.
 * @param baseUrl - the character plugin's context base URL.
 * @param dependencies - the dependency names the snapshot package declares.
 * @param dependencySource - the captured package's original directory, for resolving them.
 * @returns the kind of module root this left in place.
 */
export async function ensureModuleRoot(
  rootDir: string, baseUrl: string | undefined, dependencies: readonly string[], dependencySource: string,
): Promise<'link' | 'mirror'> {
  const profileModules = profileNodeModulesOf(baseUrl)
  if (!await directoryOf(profileModules)) {
    throw refuse('GAME_SNAPSHOT_UNAVAILABLE', `the host profile has no node_modules at ${profileModules}`, {
      reason: 'module-root-unavailable', path: profileModules,
    })
  }
  const target = join(rootDir, 'node_modules')
  const existing = await lstat(target).catch(() => undefined)
  if (existing !== undefined && await sameDirectory(target, profileModules)) {
    if ((await unresolvedDependencies(rootDir, dependencies)).length === 0) return 'link'
    return await mirror(target, profileModules, dependencies, dependencySource)
  }
  if (existing !== undefined) {
    if (!existing.isDirectory()) throw unavailable(target, 'the snapshot carries an unusable node_modules entry')
    return await completeMirror(target, profileModules, dependencies, dependencySource)
  }
  await linkDirectory(target, profileModules)
  if ((await unresolvedDependencies(rootDir, dependencies)).length === 0) return 'link'
  return await mirror(target, profileModules, dependencies, dependencySource)
}

/** Replace a module root with a mirror of the profile plus the missing dependencies. 把模块根替换为 profile 镜像并补上缺失依赖。 */
async function mirror(
  target: string, profileModules: string, dependencies: readonly string[], dependencySource: string,
): Promise<'mirror'> {
  const existing = await lstat(target)
  if (existing.isSymbolicLink()) await unlink(target)
  else await rm(target, { recursive: true, force: true })
  await mkdir(target, { recursive: true })
  return await completeMirror(target, profileModules, dependencies, dependencySource)
}

/** Fill one mirror directory with the profile's packages and every dependency still unresolved. 用 profile 的包与仍缺的依赖填充镜像目录。 */
async function completeMirror(
  target: string, profileModules: string, dependencies: readonly string[], dependencySource: string,
): Promise<'mirror'> {
  for (const entry of await readdir(profileModules, { withFileTypes: true })) {
    if (entry.isDirectory()) await linkDirectory(join(target, entry.name), join(profileModules, entry.name))
  }
  for (const dependency of await unresolvedDependencies(target, dependencies)) {
    const location = moduleDirOf(dependencySource, dependency)
    if (location === undefined) throw unavailable(join(target, ...dependency.split('/')), `cannot resolve dependency ${dependency}`)
    await linkDirectory(join(target, ...dependency.split('/')), location)
  }
  const still = await unresolvedDependencies(target, dependencies)
  if (still.length > 0) throw unavailable(target, `cannot make ${still.join(', ')} resolvable from the snapshot`)
  return 'mirror'
}

/** The declared dependencies that do not resolve from one module root. 从一个模块根解析不到的声明依赖。 */
async function unresolvedDependencies(rootDir: string, dependencies: readonly string[]): Promise<readonly string[]> {
  const require = createRequire(join(rootDir, 'package.json'))
  return dependencies.filter(dependency => tryResolve(require, dependency) === undefined)
}

/** Resolve one dependency's package directory from the captured package's own location. 从被抓取包自身位置解析一个依赖的包目录。 */
function moduleDirOf(dependencySource: string, dependency: string): string | undefined {
  const require = createRequire(join(dependencySource, 'package.json'))
  const manifest = tryResolve(require, `${dependency}/package.json`)
  if (manifest !== undefined) return dirname(manifest)
  for (const root of require.resolve.paths(dependency) ?? []) {
    const candidate = join(root, ...dependency.split('/'))
    if (existsSync(join(candidate, 'package.json'))) return candidate
  }
  return undefined
}

/** Resolve one specifier, returning undefined instead of throwing. 解析一个说明符；失败时返回空而不是抛错。 */
function tryResolve(require: NodeRequire, specifier: string): string | undefined {
  try {
    return require.resolve(specifier)
  } catch {
    return undefined
  }
}

/** Link one directory with a junction on Windows and a directory symlink elsewhere. 在 Windows 用 junction、其它平台用目录符号链接来链一个目录。 */
async function linkDirectory(target: string, source: string): Promise<void> {
  await mkdir(dirname(target), { recursive: true })
  try {
    await symlink(source, target, process.platform === 'win32' ? 'junction' : 'dir')
  } catch (error: unknown) {
    throw unavailable(target, `cannot link ${source}: ${String(error)}`)
  }
}

/** Whether one path is a directory. 一个路径是否为目录。 */
async function directoryOf(path: string): Promise<boolean> {
  return (await stat(path).catch(() => undefined))?.isDirectory() === true
}

/** Whether one link resolves to the same directory as the expected target. 一个链接是否解析到与期望目标相同的目录。 */
async function sameDirectory(link: string, expected: string): Promise<boolean> {
  const [actual, wanted] = await Promise.all([realpath(link).catch(() => undefined), realpath(expected).catch(() => undefined)])
  if (actual === undefined || wanted === undefined) return false
  return normalizePath(actual) === normalizePath(wanted)
}

/** Normalize one absolute path for comparison (case-insensitive on Windows). 归一化一个绝对路径以便比较（Windows 不区分大小写）。 */
function normalizePath(path: string): string {
  const absolute = resolve(path)
  return process.platform === 'win32' ? absolute.toLowerCase() : absolute
}

/** The structured refusal for one module-root failure. 一个模块根失败的结构化拒绝。 */
function unavailable(path: string, detail: string) {
  return refuse('GAME_SNAPSHOT_UNAVAILABLE', `the snapshot module root is unusable: ${detail}`, {
    reason: 'module-root-unavailable', path,
  })
}

/** Convert one base URL (or absolute path) to a local path. 把一个基址（或绝对路径）转为本地路径。 */
function localPathOf(baseUrl: string): string {
  try {
    return fileURLToPath(baseUrl)
  } catch {
    return isAbsolute(baseUrl) ? baseUrl : resolve(baseUrl)
  }
}
