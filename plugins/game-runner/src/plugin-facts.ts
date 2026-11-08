/**
 * The host's formal install facts for the license economy: what the Loader really has
 * enabled, which exact package version that entry resolves to, and the module to install
 * into an agent scope. Installation is never decided by scanning directories: the Loader
 * entry is the install fact, `ctx.pluginPackages.packageOf()` is the version fact, and the
 * module comes from Node's own resolution of that entry's specifier.
 *
 * 插件经济用的宿主正式安装事实：Loader 真正启用了什么、该 entry 解析到哪个确切包版本、以及要装进 agent
 * 作用域的模块。安装事实绝不由扫目录决定：Loader entry 就是安装事实，`ctx.pluginPackages.packageOf()` 是
 * 版本事实，模块来自 Node 对该 entry 说明符的自身解析。
 *
 * @module @veren/game-runner/plugin-facts
 */

import { createRequire } from 'node:module'
import { basename, isAbsolute, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { Plugin } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/cordis-plugin-loader'
import type {} from '@deepseek-ai/dsh-app-boot'
import type { InstalledPlugin, PluginFactsPort } from './license-scope.ts'

/** One Loader entry reduced to the facts this adapter needs. 一个 Loader entry 归约为本适配器需要的事实。 */
export interface EntryFact {
  /** The module specifier the Loader entry names. Loader entry 点名的模块说明符。 */
  readonly moduleName: string
  /** Whether the Loader really enables this entry. Loader 是否真正启用该 entry。 */
  readonly enabled: boolean
  /** The exact installed version, when the profile package lookup answers. 已装确切版本（profile 包查询有答案时）。 */
  readonly version: string | undefined
  /** The canonical package name read from the manifest or the module declaration. 从清单或模块声明读到的规范包名。 */
  readonly packageName?: string
  /** The version the build itself declares, used when the profile lookup cannot answer. 构建自身声明的版本，profile 查询答不出时使用。 */
  readonly declaredVersion?: string
}

/** The two official reads the adapter performs, injectable so a unit test never needs a Loader. 适配器执行的两次官方读取，可注入，因此单测不需要真实 Loader。 */
export interface FactsReads {
  entries(): readonly EntryFact[]
  /** Import one installed module by its Loader specifier, resolved from the entry's own base URL. 按 Loader 说明符导入已装模块，从该 entry 自己的 base URL 解析。 */
  importModule(specifier: string, baseUrl?: string): Promise<Plugin | undefined>
}

/** The bare package name of a module specifier, including its scope. 模块说明符的裸包名（含 scope）。 */
export function barePackageName(specifier: string): string {
  const parts = specifier.split('/')
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0] ?? ''
}

/** One fact port over injected Loader reads. 基于注入的 Loader 读取的事实端口。 */
export class HostPluginFacts implements PluginFactsPort {
  /** @param reads - the Loader entry list and the module importer. Loader entry 列表与模块导入器。 */
  constructor(private readonly reads: FactsReads) {}

  /**
   * Read one package's real install: an enabled Loader entry, its exact version and its
   * module. A disabled, unknown or unversioned entry is "not installed", so the licence
   * fails loud instead of installing a module the host never confirmed.
   * 读取某个包的真实安装：启用的 Loader entry、确切版本与模块。禁用、未知或无版本的 entry 都算「未安装」，
   * 因此授权会大声失败，而不是安装宿主从未确认的模块。
   * @param packageName - the bare package the licence names. 授权点名的裸包名。
   * @returns the install fact, or undefined when this host does not really install it. 安装事实；宿主并未真正安装时为空。
   */
  async installed(packageName: string): Promise<InstalledPlugin | undefined> {
    const entry = this.reads.entries().find(candidate => candidate.enabled && matchesPackage(candidate, packageName))
    const version = entry === undefined ? undefined : entry.version ?? entry.declaredVersion
    if (entry === undefined || version === undefined) return undefined
    const module = await this.reads.importModule(entry.moduleName)
    return module === undefined ? undefined : { version, module }
  }
}

/**
 * Resolve one Loader specifier to a module URL. A bare package resolves from the Loader
 * entry's own base URL (the profile tree), never from this plugin's own module context —
 * that is why a profile-linked package is invisible to a plain import.
 * 把一个 Loader 说明符解析为模块 URL。裸包从 Loader entry 自己的 base URL（profile 树）解析，绝不使用本插件
 * 自己的模块上下文——这正是 profile link 的包对普通 import 不可见的原因。
 * @param specifier - the entry name: bare package, absolute path or file URL.
 * @param baseUrl - the entry's resolution base.
 * @returns the importable URL, or undefined when it cannot be resolved.
 */
export function resolveTarget(specifier: string, baseUrl?: string): string | undefined {
  if (specifier.startsWith('file:')) return specifier
  if (isAbsolute(specifier)) return pathToFileURL(specifier).href
  const base = baseUrl === undefined ? undefined : absolutePathOf(baseUrl)
  if (base === undefined) return undefined
  const anchor = basename(base).includes('.') ? base : join(base, 'package.json')
  try {
    return pathToFileURL(createRequire(anchor).resolve(specifier)).href
  } catch {
    return undefined
  }
}

/**
 * Whether one Loader entry is the package the licence names. A local-path install spells
 * the entry as a directory or a file URL while the licence names the package, so the
 * comparison covers the bare specifier, the canonical package name and the path tail.
 * 一个 Loader entry 是否就是授权点名的包。本地路径安装的 entry 写成目录或文件 URL，而授权写的是包名，
 * 因此比较覆盖裸说明符、规范包名与路径尾段。
 * @param entry - one Loader entry fact.
 * @param packageName - the package the licence names.
 * @returns whether they name the same package.
 */
export function matchesPackage(entry: EntryFact, packageName: string): boolean {
  const candidates = [entry.packageName, barePackageName(entry.moduleName), pathPackageName(entry.moduleName)]
  return candidates.some(candidate => candidate !== undefined && candidate === packageName)
}

/** Whether one path segment is a module file or a build directory rather than the package directory. 某路径段是模块文件或构建目录而非包目录。 */
function isBuildSegment(segment: string | undefined): boolean {
  if (segment === undefined) return false
  return segment.includes('.') || ['dist', 'lib', 'build', 'src', 'esm', 'cjs'].includes(segment)
}

/** The package name a local path or file URL ends with, including a scope directory. 本地路径或文件 URL 末尾的包名（含 scope 目录）。 */
export function pathPackageName(specifier: string): string | undefined {
  const path = specifier.startsWith('file:') ? fileURLToPath(specifier) : isAbsolute(specifier) ? specifier : undefined
  if (path === undefined) return undefined
  const parts = path.replaceAll('\\', '/').split('/').filter(part => part !== '')
  /** A file URL points at a built module, so skip the file and any build directory segment. 文件 URL 指向构建产物，因此跳过文件与构建目录段。 */
  while (parts.length > 0 && isBuildSegment(parts[parts.length - 1])) parts.pop()
  const last = parts[parts.length - 1]
  if (last === undefined) return undefined
  const parent = parts[parts.length - 2]
  return parent !== undefined && parent.startsWith('@') ? `${parent}/${last}` : last
}

/** Convert one file URL to a local path, refusing a URL that is not absolute on this platform. 把文件 URL 转为本地路径；在本平台不是绝对路径时拒绝。 */
function absolutePathOf(baseUrl: string): string | undefined {
  try {
    return fileURLToPath(baseUrl)
  } catch {
    return undefined
  }
}
