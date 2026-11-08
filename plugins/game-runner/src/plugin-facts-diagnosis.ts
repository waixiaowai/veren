/**
 * The operator-facing diagnosis of what the running process really sees: the Loader
 * entries the install-fact adapter would read, the snapshot the draft refresh consumes,
 * and whether the licence assembly would report one package as installed. It exists
 * because the same name can resolve differently inside the process than from a profile
 * on disk, and a failing assembly needs that truth in one response.
 *
 * operator 可见的进程内真相诊断：安装事实适配器会读到的 Loader entry、草稿刷新消费的快照，以及授权装配
 * 是否会判某包已安装。同一个名字在进程内与磁盘 profile 上的解析可能不同，装配失败需要一次响应就看清楚。
 *
 * @module @veren/game-runner/plugin-facts-diagnosis
 */

import type { Context } from '@deepseek-ai/cordis'
import type { EconomyFactsEntry } from './character-economy.ts'
import { hostPluginSnapshot, SnapshotPluginFacts } from './plugin-snapshot.ts'

/** One package as the host's lookup returns it. 宿主包查询返回的一个包。 */
interface PackageFact {
  readonly name: string
  readonly version: string | undefined
}

/** The host package lookup the diagnosis reads. 诊断读取的宿主包查询。 */
interface PackageLookup {
  packageOf(specifier: string, parentURL: string): PackageFact | undefined
}

/** One Loader entry exactly as the adapter reads it. 适配器读到的一条 Loader entry。 */
export interface RawLoaderEntry {
  readonly moduleName: string
  readonly enabled: boolean
  readonly baseUrl: string | undefined
  /** Whether the entry really carries an imported module namespace. entry 是否真的带有已导入的模块命名空间。 */
  readonly hasModuleNamespace: boolean
  /** The capability declaration fields the module exports, when any. 模块导出的能力声明字段（若有）。 */
  readonly declaredModuleName?: string
  readonly declaredVersion?: string
  /** What the host's own package lookup answers for this entry. 宿主自己的包查询对该 entry 的答案。 */
  readonly lookupName?: string
  readonly lookupVersion?: string
  readonly lookupError?: string
}

/** What one diagnosis call reports. 一次诊断返回的内容。 */
export interface PluginFactsDiagnosis {
  readonly packageName: string
  /** Whether the process can see a Loader service at all. 进程是否看得到 Loader 服务。 */
  readonly loaderVisible: boolean
  /** Whether the optional package lookup is composed. 可选的包查询是否已组合。 */
  readonly packageLookupVisible: boolean
  readonly entryCount: number
  /** The snapshot entries the draft refresh consumes. 草稿刷新消费的快照条目。 */
  readonly entries: readonly EconomyFactsEntry[]
  /** Every Loader entry the adapter reads, unfiltered. 适配器读取的全部 Loader entry（未过滤）。 */
  readonly raw: readonly RawLoaderEntry[]
  /** What the licence assembly would answer for this package, and whether its module can be loaded. 授权装配对该包的答案，以及其模块能否加载。 */
  readonly installed: {
    readonly found: boolean
    readonly version?: string
    readonly source: 'snapshot' | 'none'
    readonly moduleLoaded: boolean
    /** Why the module could not load, when it could not. 模块加载失败时的原因。 */
    readonly moduleError?: string
  }
}

/**
 * Diagnose one package inside this process.
 * @param ctx - the host context carrying the Loader service.
 * @param packageName - the package the caller is debugging.
 * @returns the loader entries, the snapshot entries and the install verdict.
 */
export async function pluginFactsDiagnosis(ctx: Context, packageName: string): Promise<PluginFactsDiagnosis> {
  const loader = ctx.get('loader')
  const packages = ctx.get('pluginPackages')
  const raw = loader === undefined ? [] : readRaw(loader, packages)
  const snapshotPort = hostPluginSnapshot(ctx)
  const entries = snapshotPort === undefined ? [] : (await snapshotPort.snapshot()).entries
  const facts = snapshotPort === undefined ? undefined : new SnapshotPluginFacts(snapshotPort)
  const attempt = facts === undefined ? undefined : await facts.attempt(packageName)
  return {
    packageName, loaderVisible: loader !== undefined, packageLookupVisible: packages !== undefined,
    entryCount: raw.length, entries, raw,
    installed: attempt === undefined || !attempt.found
      ? { found: false, source: 'none', moduleLoaded: false }
      : {
        found: true, source: 'snapshot', moduleLoaded: attempt.moduleLoaded,
        ...attempt.version === undefined ? {} : { version: attempt.version },
        ...attempt.moduleError === undefined ? {} : { moduleError: attempt.moduleError },
      },
  }
}

/** Read every Loader entry with the facts the adapter derives from it. 读取每条 Loader entry 及适配器由它推导的事实。 */
function readRaw(
  loader: { entries(): Iterable<{ options: { name: string; group?: boolean | null }; disabled: boolean; moduleNamespace: unknown; parent: { tree: { ctx: { baseUrl?: string } } } }> },
  packages: PackageLookup | undefined,
): readonly RawLoaderEntry[] {
  const rows: RawLoaderEntry[] = []
  for (const entry of loader.entries()) {
    if (entry.options.group) continue
    const baseUrl = entry.parent.tree.ctx.baseUrl
    const declared = declaredOf(entry.moduleNamespace)
    const lookup = packages === undefined || baseUrl === undefined ? undefined : safeLookup(packages, entry.options.name, baseUrl)
    rows.push({
      moduleName: entry.options.name, enabled: !entry.disabled, baseUrl,
      hasModuleNamespace: entry.moduleNamespace !== undefined && entry.moduleNamespace !== null,
      ...declared?.moduleName === undefined ? {} : { declaredModuleName: declared.moduleName },
      ...declared?.version === undefined ? {} : { declaredVersion: declared.version },
      ...lookup?.name === undefined ? {} : { lookupName: lookup.name },
      ...lookup?.version === undefined ? {} : { lookupVersion: lookup.version },
      ...lookup?.error === undefined ? {} : { lookupError: lookup.error },
    })
  }
  return rows
}

/** One package lookup that never throws into the diagnosis. 不会把异常抛进诊断的包查询。 */
function safeLookup(
  packages: PackageLookup, specifier: string, baseUrl: string,
): { readonly name?: string; readonly version?: string; readonly error?: string } {
  try {
    const found = packages.packageOf(specifier, baseUrl)
    return found === undefined ? {} : { name: found.name, ...found.version === undefined ? {} : { version: found.version } }
  } catch (error: unknown) {
    return { error: error instanceof Error ? error.message : String(error) }
  }
}

/** Read the capability declaration a module namespace exports. 读取模块命名空间导出的能力声明。 */
function declaredOf(namespace: unknown): { readonly moduleName?: string; readonly version?: string } | undefined {
  if (typeof namespace !== 'object' || namespace === null) return undefined
  const metadata = (namespace as Record<string, unknown>)['metadata']
  if (typeof metadata !== 'object' || metadata === null) return undefined
  const record = metadata as Record<string, unknown>
  return {
    ...typeof record['moduleName'] === 'string' ? { moduleName: record['moduleName'] } : {},
    ...typeof record['version'] === 'string' ? { version: record['version'] } : {},
  }
}
