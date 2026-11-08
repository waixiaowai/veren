/**
 * The equipment-to-plugin table: every equippable capability names one real DSH
 * tool plugin package, the exact tools that package registers, and the version
 * range the deployment must satisfy. The character catalog and the execution
 * side both read this one table, so what the UI promises is what the run loads.
 *
 * 装备到插件的绑定表：每种可装备能力都点名一个真实的 DSH 工具插件包、该包真正注册的工具名，以及部署必须满足的版本
 * 区间。角色目录与执行侧读同一张表，因此 UI 承诺的就是运行真正加载的。
 *
 * @module @veren/game-domain/plugins
 */

/** The DSH version range every bound tool plugin must satisfy. 每个被绑定的工具插件必须满足的 DSH 版本区间。 */
export const DSH_TOOL_RANGE = '>=0.2.1-rc.2 <0.3.0'

/** One equipment capability's fixed plugin binding. 一种装备能力的固定插件绑定。 */
export interface ToolPluginBinding {
  /** The package this capability really installs. 该能力真正安装的包。 */
  readonly packageName: string
  /** The version range the installed package must satisfy. 已安装包必须满足的版本区间。 */
  readonly versionRange: string
  /** The capability key this binding grants. 该绑定授予的能力键。 */
  readonly capability: string
  /** The tool names this package registers; the install is verified against them. 该包注册的工具名；装配后据此校验。 */
  readonly tools: readonly string[]
  /** The plugin config the capability runs with. 能力运行时使用的插件配置。 */
  readonly config: Readonly<Record<string, string | boolean | number>>
}

/**
 * Every capability an equipment item may grant. The five entries name five
 * distinct packages on purpose: sharing one package across different capabilities
 * is the defect this table replaces.
 * 装备可授予的全部能力。五项刻意对应五个互不相同的包：多个能力共用一个包正是本表要取代的缺陷。
 */
export const TOOL_PLUGINS: Readonly<Record<string, ToolPluginBinding>> = {
  'write-files': {
    packageName: '@deepseek-ai/dsh-tool-fs',
    versionRange: DSH_TOOL_RANGE,
    capability: 'write-files',
    tools: ['read', 'write', 'edit'],
    config: { applyPatch: false },
  },
  'file-search': {
    packageName: '@deepseek-ai/dsh-tool-fs-search',
    versionRange: DSH_TOOL_RANGE,
    capability: 'file-search',
    tools: ['glob', 'grep'],
    config: { sampleOverCapGlobResults: false },
  },
  'shell-access': {
    packageName: '@deepseek-ai/dsh-tool-pwsh',
    versionRange: DSH_TOOL_RANGE,
    capability: 'shell-access',
    tools: ['pwsh'],
    config: {},
  },
  'web-access': {
    packageName: '@deepseek-ai/dsh-tool-web',
    versionRange: DSH_TOOL_RANGE,
    capability: 'web-access',
    tools: ['web_search', 'web_fetch'],
    config: {},
  },
  'job-control': {
    packageName: '@deepseek-ai/dsh-tool-jobs',
    versionRange: DSH_TOOL_RANGE,
    capability: 'job-control',
    tools: ['job_output', 'job_list', 'job_kill'],
    config: { maxConsecutiveWakes: 10 },
  },
}

/**
 * The tools every run may use without equipment, because the host base
 * composition always mounts them. Nothing else is free: every other tool must be
 * granted by an equipped capability.
 * 无需装备即可使用的工具，因为宿主基础组合总是加载它们。除此之外没有免费工具：其余工具必须由已装备能力授予。
 */
export const BASE_TOOLS: readonly string[] = ['todo_write']

/** Read one capability's binding, or undefined when no equipment grants it. 读一项能力的绑定；没有装备授予时为空。 */
export function toolPluginOf(capability: string | undefined): ToolPluginBinding | undefined {
  if (capability === undefined) return undefined
  return Object.hasOwn(TOOL_PLUGINS, capability) ? TOOL_PLUGINS[capability] : undefined
}

/** Resolve the distinct bindings of the given capabilities, in first-occurrence order. 解析给定能力的去重绑定，保留首次出现顺序。 */
export function toolPluginsOf(capabilities: readonly (string | undefined)[]): readonly ToolPluginBinding[] {
  const bindings: ToolPluginBinding[] = []
  const seen = new Set<string>()
  for (const capability of capabilities) {
    const binding = toolPluginOf(capability)
    if (binding === undefined || seen.has(binding.packageName)) continue
    seen.add(binding.packageName)
    bindings.push(binding)
  }
  return bindings
}
