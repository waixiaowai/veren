/**
 * The snapshot adapter over the host Loader: one projection of what is installed and
 * enabled, which both the draft refresh and the licence assembly consume, so the two
 * derivations can never drift. A build without a capability declaration is a host plugin,
 * not a shop product, and stays out of the snapshot.
 *
 * 宿主 Loader 之上的快照适配器：一份「装了什么、启用了什么」的投影，草稿刷新与授权装配共用，两套推导不可能
 * 漂移。没有能力声明的构建是宿主插件而非商店商品，不进入快照。
 *
 * @module @veren/game-runner/plugin-snapshot
 */

import type { Context, Plugin } from '@deepseek-ai/cordis'
import type { EconomyFactsEntry, EconomyFactsPort, EconomySkillFact } from './character-economy.ts'
import type { InstalledPlugin, PluginFactsPort, PluginInstallAttempt } from './license-scope.ts'
import { barePackageName, pathPackageName, resolveTarget } from './plugin-facts.ts'

/** The capability declaration a real plugin module may export for the shop. 真实插件模块可能为商店导出的能力声明。 */
export interface DeclaredCapability {
  /** The installed module name; absent means the Loader specifier is the name. 已装模块名；缺省表示 Loader 说明符即名字。 */
  readonly moduleName?: string
  readonly title?: string
  readonly summary?: string
  readonly version?: string
  readonly tools?: readonly (string | { readonly name: string })[]
  readonly skills?: readonly EconomySkillFact[]
  readonly permissions?: {
    readonly writesOutsideWorkspace?: boolean
    readonly credentials?: readonly string[]
    readonly network?: readonly string[]
    readonly externalWrites?: boolean
  }
  readonly compatibility?: { readonly dsh?: string }
}

/**
 * The character-side facts adapter: one snapshot of what the Loader really carries, with
 * each plugin's own capability declaration mapped onto the shop's entry shape. A plugin
 * that exports nothing is reported as a draft problem instead of an invented product.
 * 角色侧事实适配器：把 Loader 真正携带的东西变成一份快照，并把每个插件自己的能力声明映射为商店条目形状。
 * 什么都没导出的插件被报告为草稿问题，而不是编造出来的商品。
 */
export class HostPluginSnapshot implements EconomyFactsPort {
  /** @param ctx - the host context carrying the Loader and the package lookup. 携带 Loader 与包查询的宿主上下文。 */
  constructor(private readonly ctx: Context) {}

  /** Read the current snapshot; entries the host cannot state are listed as unknown. 读取当前快照；宿主说不出的条目列为 unknown。 */
  async snapshot(): Promise<{ readonly entries: readonly EconomyFactsEntry[]; readonly unknown: Readonly<Record<string, string>> }> {
    const loader = this.ctx.get('loader')
    if (loader === undefined) return { entries: [], unknown: { loader: 'this deployment has no Loader service' } }
    const packages = this.ctx.get('pluginPackages')
    const unknown: Record<string, string> = {}
    const entries: EconomyFactsEntry[] = []
    for (const entry of loader.entries()) {
      if (entry.options.group) continue
      const declared = declaredOf(entry.moduleNamespace)
      /** Only a build that exports a capability declaration is an economy offer; anything else is a host plugin, not a product. 只有导出能力声明的构建才是经济商品；其余是宿主插件，不是商品。 */
      if (declared === undefined) continue
      const baseUrl = entry.parent.tree.ctx.baseUrl ?? entry.ctx.baseUrl ?? this.ctx.baseUrl
      const version = packages === undefined || baseUrl === undefined ? undefined : packages.packageOf(entry.options.name, baseUrl)?.version
      const packageName = declared.moduleName ?? barePackageName(entry.options.name)
      if (version === undefined) unknown[packageName] = 'the host could not determine the installed version'
      entries.push(factsEntryOf(packageName, entry.options.name, version ?? declared?.version ?? '', declared, entry.disabled, entry.fiber !== undefined, baseUrl))
    }
    return { entries, unknown }
  }
}

/**
 * Build the character-side snapshot adapter from the host context, or undefined without a
 * Loader, so a unit-test composition never pretends to have host facts.
 * 从宿主上下文构建角色侧快照适配器；没有 Loader 时为空，因此单测组合绝不假装拥有宿主事实。
 * @param ctx - the host context carrying the Loader.
 * @returns the port, or undefined without a Loader.
 */
export function hostPluginSnapshot(ctx: Context): EconomyFactsPort | undefined {
  return ctx.get('loader') === undefined ? undefined : new HostPluginSnapshot(ctx)
}

/** Normalize the module namespace a Loader entry carries into its declared capability. 把 Loader entry 的模块命名空间归一化为其能力声明。 */
function declaredOf(namespace: unknown): DeclaredCapability | undefined {
  if (typeof namespace !== 'object' || namespace === null) return undefined
  const record = namespace as Record<string, unknown>
  const value = record['metadata']
  return typeof value === 'object' && value !== null ? value as DeclaredCapability : undefined
}

/** Project one Loader entry plus its declaration onto the shop's entry shape. 把一个 Loader entry 与其声明投影为商店条目形状。 */
function factsEntryOf(
  packageName: string, moduleName: string, version: string,
  declared: DeclaredCapability | undefined, disabled: boolean, running: boolean, baseUrl: string | undefined,
): EconomyFactsEntry {
  return {
    packageName, moduleName, version, enabled: !disabled, fiberPhase: running && !disabled ? 'active' : 'pending',
    ...baseUrl === undefined ? {} : { baseUrl },
    description: declared?.summary ?? '',
    tools: (declared?.tools ?? []).map(tool => typeof tool === 'string' ? { name: tool } : tool),
    skills: declared?.skills ?? [],
    permissions: declared?.permissions === undefined
      ? { writesOutsideWorkspace: false, credentials: [], network: [], externalWrites: false, declared: false }
      : { ...declared.permissions, declared: true },
    compatibility: { dsh: declared?.compatibility?.dsh ?? '' },
    draftProblems: [],
  }
}

/** Build the licence fact port over the same snapshot the draft refresh consumes. 在同一份草稿刷新快照上构建授权事实端口。 */
export function hostPluginFacts(ctx: Context): PluginFactsPort | undefined {
  const snapshot = hostPluginSnapshot(ctx)
  return snapshot === undefined ? undefined : new SnapshotPluginFacts(snapshot)
}

/** One fact port over the snapshot; the licence assembly and the refresh share this derivation. 基于快照的事实端口；授权装配与刷新共用此推导。 */
export class SnapshotPluginFacts implements PluginFactsPort {
  /**
   * @param snapshot - the host facts snapshot port.
   * @param imports - the module importer; tests replace it.
   */
  constructor(
    private readonly snapshot: EconomyFactsPort,
    private readonly imports: (specifier: string) => Promise<unknown> = importModule,
  ) {}

  /** Read the snapshot entry this package names, when the host really installs it. 读取该包点名的快照 entry（宿主确实安装时）。 */
  async entryOf(packageName: string): Promise<EconomyFactsEntry | undefined> {
    const { entries } = await this.snapshot.snapshot()
    return entries.find(candidate => candidate.enabled && entryMatches(candidate, packageName))
  }

  /** Read one package's install from the snapshot; a missing or unversioned entry is not installed. 从快照读某包安装；缺失或无版本的 entry 视为未安装。 */
  async installed(packageName: string): Promise<InstalledPlugin | undefined> {
    const attempt = await this.attempt(packageName)
    return attempt.moduleLoaded && attempt.version !== undefined && attempt.module !== undefined
      ? { version: attempt.version, module: attempt.module }
      : undefined
  }

  /** Read the attempt with the real load failure reason, so a refusal is diagnosable. 读取带真实加载失败原因的尝试，拒绝因此可诊断。 */
  async attempt(packageName: string): Promise<PluginInstallAttempt> {
    const entry = await this.entryOf(packageName)
    if (entry === undefined || entry.version === '') {
      return { found: false, moduleLoaded: false, ...entry === undefined ? {} : { entry: entryFactOf(entry) } }
    }
    const loaded = await this.tryImport(entry)
    return {
      found: true, version: entry.version, moduleLoaded: loaded.module !== undefined,
      ...loaded.module === undefined ? {} : { module: loaded.module },
      ...loaded.moduleError === undefined ? {} : { moduleError: loaded.moduleError },
      entry: entryFactOf(entry),
    }
  }

  /** Import one snapshot entry, keeping the failure code and message. 导入一条快照 entry，保留失败的 code 与 message。 */
  private async tryImport(entry: EconomyFactsEntry): Promise<{ readonly module?: Plugin; readonly moduleError?: string }> {
    /** The importer may resolve on its own; the base URL resolution is the production path. 导入器可能自行解析；base URL 解析是生产路径。 */
    const target = resolveTarget(entry.moduleName, entry.baseUrl) ?? entry.moduleName
    try {
      const plugin = pluginValueOf(await this.imports(target))
      return plugin === undefined ? { moduleError: 'no plugin value (no default export, no apply, not a function)' } : { module: plugin }
    } catch (error: unknown) {
      return { moduleError: describeImportError(error) }
    }
  }
}

/** Whether one snapshot entry is the package a licence names. 快照 entry 是否就是授权点名的包。 */
function entryMatches(entry: EconomyFactsEntry, packageName: string): boolean {
  return entry.packageName === packageName
    || barePackageName(entry.moduleName) === packageName
    || pathPackageName(entry.moduleName) === packageName
}

/** Import one module from an already-resolved target URL; a failed load is "not installed". 从已解析目标 URL 导入模块；加载失败即「未安装」。 */
async function importModule(specifier: string): Promise<unknown> {
  try {
    return await import(specifier)
  } catch {
    return undefined
  }
}

/**
 * Accept every plugin value Cordis itself accepts: a default export, a module namespace
 * that carries apply (the Function/Object plugin form this repo uses: export name/Config/
 * apply with no default), or a bare function. Loader-loaded modules are never required to
 * have a default export.
 * 接受 Cordis 自身接受的所有插件值：default 导出、带 apply 的模块命名空间（本仓库使用的 Function/Object 形式：
 * 导出 name/Config/apply、无 default），或裸函数。Loader 加载的模块绝不要求存在 default 导出。
 * @param value - the imported module value.
 * @returns the plugin value, or undefined when it carries none.
 */
export function pluginValueOf(value: unknown): Plugin | undefined {
  if (typeof value === 'function') return value as Plugin
  if (typeof value !== 'object' || value === null) return undefined
  const record = value as Record<string, unknown>
  const candidate = record['default'] ?? value
  if (typeof candidate === 'function') return candidate as Plugin
  if (typeof candidate === 'object' && candidate !== null && typeof (candidate as Record<string, unknown>)['apply'] !== 'undefined') {
    return candidate as Plugin
  }
  return undefined
}

/** Project one snapshot entry onto the diagnosis shape. 把一条快照 entry 投影为诊断形状。 */
function entryFactOf(entry: EconomyFactsEntry): { readonly moduleName: string; readonly baseUrl?: string; readonly version?: string } {
  return {
    moduleName: entry.moduleName,
    ...entry.baseUrl === undefined ? {} : { baseUrl: entry.baseUrl },
    ...entry.version === '' ? {} : { version: entry.version },
  }
}

/** One import failure's stable code and message. 一次导入失败的稳定 code 与消息。 */
function describeImportError(error: unknown): string {
  if (error instanceof Error) {
    const code = (error as { readonly code?: unknown }).code
    return `${typeof code === 'string' ? code : error.name}: ${error.message}`
  }
  return String(error)
}
