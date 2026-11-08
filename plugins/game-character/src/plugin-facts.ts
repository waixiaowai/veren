/**
 * The host plugin facts port: the character service never scans directories or guesses
 * what is installed. The host adapter (Loader / plugin inventory / package manifest,
 * wired later) answers one structured snapshot, and every field the host cannot state is
 * marked unknown instead of invented — a missing version must never look like "0.0.0".
 *
 * A structured stub drives the tests and a deployment without the adapter stays honest:
 * it reports an empty snapshot plus the reason, so drafts simply never appear.
 *
 * 宿主插件事实端口：角色服务绝不扫描目录、绝不猜测装了什么。宿主适配器（Loader / 插件清单 / 包清单，
 * 稍后接线）回答一份结构化快照；宿主说不出的字段一律标注未知，绝不编造——缺失版本不得看起来像 "0.0.0"。
 *
 * 结构化桩驱动测试；未接适配器的部署保持诚实：报告空快照加原因，因此草稿自然不出现。
 *
 * @module @veren/game-character/plugin-facts
 */

/** One tool a plugin version registers. 插件版本注册的一项工具。 */
export interface PluginToolFact {
  readonly name: string
}

/** One skill declaration carried by a plugin version. 插件版本携带的一项技能声明。 */
export interface PluginSkillFact {
  readonly id: string
  readonly name: string
  /** Steps added per level; keys are level numbers as text. 每级追加的步骤；键是等级数字文本。 */
  readonly levelSteps: Readonly<Record<string, readonly string[]>>
  /** Token-budget bonus in basis points. 以基点计的 token 预算加成。 */
  readonly budgetBp?: number
  /** Content checks the skill appends to acceptance. 技能追加到验收的内容检查。 */
  readonly checks?: readonly string[]
}

/** The permissions a plugin version declares. 插件版本声明的权限。 */
export interface PluginPermissionFact {
  readonly writesOutsideWorkspace: boolean
  readonly credentials: readonly string[]
  readonly network: readonly string[]
  readonly externalWrites: boolean
  /** False when the host reported no permission declaration at all. 宿主完全未报告权限声明时为 false。 */
  readonly declared: boolean
}

/** The host compatibility a plugin version declares. 插件版本声明的宿主兼容性。 */
export interface PluginCompatibilityFact {
  /** The DSH version range; empty when the host reported none. DSH 版本区间；宿主未报告时为空。 */
  readonly dsh: string
}

/** One installed plugin as the host facts port reports it. 宿主事实端口报告的一行已安装插件。 */
export interface PluginFactsEntry {
  readonly packageName: string
  readonly moduleName: string
  /** Empty when the host cannot determine the version; never invented. 宿主无法确定版本时为空；绝不编造。 */
  readonly version: string
  readonly enabled: boolean
  readonly fiberPhase: string
  readonly description: string
  readonly tools: readonly PluginToolFact[]
  readonly skills: readonly PluginSkillFact[]
  readonly permissions: PluginPermissionFact
  readonly compatibility: PluginCompatibilityFact
  /** Problems the host itself already knows about this entry. 宿主本身已知的该条目问题。 */
  readonly draftProblems: readonly string[]
}

/** One declared version exactly as a license snapshot and the runner's assembly consume it. 一份声明版本，按授权快照与运行器装配消费的形态。 */
export interface OfferVersionSpec {
  readonly version: string
  readonly tools: readonly PluginToolFact[]
  readonly skills: readonly PluginSkillFact[]
  readonly permissions: PluginPermissionFact
  readonly compatibility: PluginCompatibilityFact
  readonly knownIssues: readonly string[]
  readonly changes: string
  readonly issues: readonly string[]
  readonly testEvidence: readonly string[]
  readonly tokenCost: number
  readonly upgradeAdvice: string
}

/** One full host snapshot; `unknown` explains every fact the host could not state. 一份完整宿主快照；`unknown` 解释宿主说不出的每个事实。 */
export interface PluginFactsSnapshot {
  readonly entries: readonly PluginFactsEntry[]
  readonly unknown: Readonly<Record<string, string>>
}

/** The port the character service reads installed-plugin facts through. 角色服务读取已安装插件事实的端口。 */
export interface PluginFactsPort {
  /** Read one snapshot; the service never scans directories itself. 读取一份快照；服务自身绝不扫描目录。 */
  snapshot(): Promise<PluginFactsSnapshot>
}

/** A structured stub over a fixed snapshot, used by tests and by the future host adapter. 固定快照上的结构化桩，供测试与未来的宿主适配器使用。 */
export class StaticPluginFacts implements PluginFactsPort {
  /**
   * @param entries - the installed plugins to report.
   * @param unknown - what the stub cannot state, keyed by package or by fact name.
   */
  constructor(
    private readonly entries: readonly PluginFactsEntry[],
    private readonly unknown: Readonly<Record<string, string>> = {},
  ) {}

  /** Return the fixed snapshot. 返回固定快照。 */
  async snapshot(): Promise<PluginFactsSnapshot> {
    return { entries: this.entries, unknown: this.unknown }
  }
}

/** The honest default: no adapter is wired, so there is nothing to report. 诚实的默认值：未接适配器，因此没有可报告的。 */
export class EmptyPluginFacts implements PluginFactsPort {
  /** Return an empty snapshot with the reason. 返回带原因的空快照。 */
  async snapshot(): Promise<PluginFactsSnapshot> {
    return { entries: [], unknown: { host: 'no plugin facts adapter is wired in this deployment' } }
  }
}

/** An immutable default permission declaration for a version the host reported none for. 宿主未报告权限时的不可变默认声明。 */
export const UNDECLARED_PERMISSIONS: PluginPermissionFact = {
  writesOutsideWorkspace: false, credentials: [], network: [], externalWrites: false, declared: false,
}

/** Build one facts entry, filling the honest defaults for the fields host adapters often omit. 构造一条事实；宿主适配器常省略的字段用诚实默认值填充。 */
export function factsEntryOf(over: Partial<PluginFactsEntry> & { readonly packageName: string }): PluginFactsEntry {
  return {
    moduleName: over.packageName, version: '', enabled: true, fiberPhase: 'active', description: '',
    tools: [], skills: [], permissions: UNDECLARED_PERMISSIONS, compatibility: { dsh: '' },
    draftProblems: [], ...over,
  }
}
