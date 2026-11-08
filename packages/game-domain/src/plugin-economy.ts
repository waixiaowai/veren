/**
 * The plugin-author economy's pure vocabulary and offer rules: what one plugin
 * version declares (tools, skills, permissions, compatibility, tests), when an
 * offer may go public, and what a trial may use. No host, no storage — every rule
 * is a deterministic function of its inputs.
 *
 * 插件作者经济的纯词汇与商品规则：一个插件版本声明什么（工具、技能、权限、兼容、测试）、商品何时可公开、
 * 试用能用什么。不碰宿主与存储——每条规则都是输入的确定性函数。
 *
 * @module @veren/game-domain/plugin-economy
 */

/** One tool a plugin registers in the host. 插件在宿主注册的一项工具。 */
export interface ToolRef {
  readonly name: string
}

/** One skill a plugin version ships: the method its levels add. 插件版本携带的一项技能：各等级追加的方法。 */
export interface SkillSpec {
  readonly id: string
  /** The plugin package that ships this skill. 携带该技能的插件包名。 */
  readonly plugin: string
  readonly name: string
  /** The profession this skill belongs to, when it is profession-specific. 技能所属职业（仅职业限定时）。 */
  readonly profession?: string
  /** The proficiency floor a learner needs before the skill is usable. 学习者可用该技能所需的熟练度下限。 */
  readonly minProficiency: number
  /** The steps added per level, 1..3; level N applies every key up to N. 各等级追加的步骤（1..3）；N 级应用所有 ≤N 的键。 */
  readonly levelSteps: Readonly<Record<number, readonly string[]>>
  /** The model-budget bonus in basis points, added to the plan's base budget (a bonus, never an absolute tier). 模型预算加成（基点），叠加到计划基础预算（是加成，绝非绝对值档位）。 */
  readonly budgetBonusBp?: number
  /** The acceptance checks this skill adds to a run. 该技能为运行追加的验收检查。 */
  readonly checks?: readonly string[]
}

/** The permissions one plugin version needs; all-empty means it needs nothing. 一个插件版本需要的权限；全空表示不需要。 */
export interface PermissionSpec {
  readonly writesOutsideWorkspace: boolean
  /** The credential scopes it reads, e.g. `git-token`. 它读取的凭据范围，例如 `git-token`。 */
  readonly credentials: readonly string[]
  /** The network hosts or schemes it reaches. 它访问的网络主机或协议。 */
  readonly network: readonly string[]
  readonly externalWrites: boolean
}

/** The host version range a plugin version supports. 插件版本支持的宿主版本区间。 */
export interface CompatibilitySpec {
  readonly dsh: string
}

/** Everything one published plugin version declares. 一个已发布插件版本声明的全部内容。 */
export interface OfferVersionSpec {
  readonly version: string
  /** The offer this version belongs to; absent when the caller passes one offer's versions. 该版本所属商品；调用方只传单一商品版本时省略。 */
  readonly offer?: string
  readonly tools: readonly ToolRef[]
  readonly skills: readonly SkillSpec[]
  readonly permissions: PermissionSpec
  readonly compatibility: CompatibilitySpec
  readonly knownIssues: readonly string[]
  readonly changes: string
  /** The issue ids this version fixes. 该版本修复的问题 id。 */
  readonly issues: readonly string[]
  /** The evidence that the version really works. 证明该版本真实可用的证据。 */
  readonly testEvidence: readonly string[]
  /** The measured model cost of one typical run, in tokens. 一次典型运行实测的模型成本（token）。 */
  readonly tokenCost?: number
  readonly upgradeAdvice: string
}

/** The commercial policy an author confirms before an offer goes public. 作者在商品公开前确认的商业政策。 */
export interface OfferPolicy {
  /** The price in VC; a licence is never sold for zero. 价格（VC）；授权绝不按零价出售。 */
  readonly priceVc: number
  readonly trialTokens: number
  readonly trialMinutes: number
  readonly upgradeNotes: string
}

/** The lifecycle of one offer. 一个商品的生命周期状态。 */
export type OfferStatus = 'pending-owner' | 'draft' | 'public' | 'delisted' | 'suspended'

/** One plugin offer as the store sees it. 商店视角下的一个插件商品。 */
export interface PluginOffer {
  readonly name: string
  readonly title: string
  readonly summary: string
  /** The verified author person; an empty value means nobody owns the offer yet. 已认证的作者人物；为空表示尚无人认领。 */
  readonly authorPerson: string
  /** The operator-verified author fact; absent or false means the claim is not verified. 运营方认证的作者事实；缺省或为假表示认领未通过。 */
  readonly authorVerified?: boolean
  readonly status: OfferStatus
  readonly currentVersion?: string
  readonly policy?: OfferPolicy
}

/** One person's licence for one exact plugin version. 某人物对某个确切插件版本的授权。 */
export interface LicenseGrant {
  readonly id: string
  readonly personId: string
  readonly offerName: string
  readonly version: string
  /** The order that delivered it; empty for a free grant. 交付该授权的订单；免费发放时为空。 */
  readonly orderId: string
  /** The capability scope the licence covers. 授权覆盖的能力范围。 */
  readonly scope: readonly string[]
  readonly createTime: string
}

/** What a trial is allowed to do: caps, workspace class and tool whitelist. 试用被允许做什么：上限、工作区类别与工具白名单。 */
export interface TrialLimits {
  readonly trialTokens: number
  readonly trialMinutes: number
  /** Trials never run in the buyer's own workspace. 试用绝不在买家自己的工作区运行。 */
  readonly workspace: 'trial-restricted'
  /** The plugin tools a trial may use, after the denied categories are removed. 试用可用的插件工具（已剔除禁止类别）。 */
  readonly tools: readonly string[]
}

/** The kind of feedback a buyer or trial run files. 买家或试用提交的反馈种类。 */
export type FeedbackKind = 'defect' | 'failure-log' | 'compatibility' | 'review'

/** The lifecycle of one feedback row. 一条反馈的生命周期状态。 */
export type FeedbackStatus = 'open' | 'acknowledged' | 'resolved' | 'closed'

/** The lifecycle of one test case. 一条测试案例的生命周期状态。 */
export type TestCaseStatus = 'draft' | 'pass' | 'fail'

/** One version a licence holder may move to, and whether that move is free. 授权持有者可迁移到的一个版本，以及是否免费。 */
export interface UpgradeOption {
  readonly offerName: string
  readonly fromVersion: string
  readonly toVersion: string
  /** True within the same major line, false across a major bump. 同一主版本线内为真，跨主版本为假。 */
  readonly free: boolean
  /** The author's advice for this upgrade. 作者对该次升级的建议。 */
  readonly advice: string
  /** Why this option exists: a free same-major move, a paid major change, or a version already licensed. 该选项的依据：同主版本免费迁移、跨主版本付费变更，或该版本已获授权。 */
  readonly reason: 'same-major' | 'major-change' | 'already-owned'
  /** A delisting stops new sales and never revokes an existing licence. 下架只停止新销售，绝不收回存量授权。 */
  readonly delistedKeepsLicense: true
}

/** The birth tools of every game preset; the host mounts these for free. 各游戏预设的出生工具；宿主免费挂载。 */
export const BASE_TOOLS_BY_PRESET: Readonly<Record<string, readonly string[]>> = {
  standard: ['read', 'write', 'edit', 'todo_write'],
  researcher: ['read', 'write', 'edit', 'todo_write', 'web_search', 'web_fetch'],
  engineer: ['read', 'write', 'edit', 'glob', 'grep', 'todo_write', 'pwsh'],
  artisan: ['read', 'write', 'edit', 'todo_write'],
  operator: ['read', 'write', 'edit', 'todo_write', 'job_list', 'job_output', 'job_kill'],
}

/** Every birth tool name, whatever the preset: a product may never sell one. 无论预设都属于出生能力的工具名：商品绝不出售它们。 */
export const HOST_BASE_TOOLS: readonly string[] = [...new Set(Object.values(BASE_TOOLS_BY_PRESET).flat())].sort()

/** Trial-forbidden tools that write outside the restricted workspace. 试用禁止的、会写到受限工作区之外的工具。 */
export const TRIAL_EXTERNAL_WRITE_TOOLS: readonly string[] = ['apply_patch', 'pwsh']

/** Trial-forbidden tools that touch credentials. 试用禁止的、会接触凭据的工具。 */
export const TRIAL_CREDENTIAL_TOOLS: readonly string[] = ['read_credentials', 'write_credentials']

/** Trial-forbidden tools that publish or release to the outside world. 试用禁止的、对外发布或释放的工具。 */
export const TRIAL_PUBLISH_TOOLS: readonly string[] = ['deploy', 'market_publish', 'plugin_publish', 'publish', 'release']

/** Every tool a trial may never use, whatever the offer declares. 无论商品声明什么，试用都不得使用的全部工具。 */
export const TRIAL_DENIED_TOOLS: readonly string[] = [
  ...TRIAL_CREDENTIAL_TOOLS, ...TRIAL_EXTERNAL_WRITE_TOOLS, ...TRIAL_PUBLISH_TOOLS,
]

/** The permission category one tool name needs; a name absent here needs none. 一个工具名所需的权限类别；表外工具不需要权限。 */
type PermissionCategory = 'credentials' | 'externalWrites' | 'network'

/**
 * The public tool-to-permission table. It names the host tools and the common
 * plugin tool names whose effect leaves the workspace, so an offer that ships one
 * of them must declare the matching permission instead of claiming it needs none.
 * 公开的工具到权限表。它点名宿主工具与常见的、效果会离开工作区的插件工具名，因此携带它们的商品必须声明对应
 * 权限，而不是声称自己什么都不需要。
 */
const TOOL_PERMISSION: Readonly<Record<string, PermissionCategory>> = {
  apply_patch: 'externalWrites', deploy: 'externalWrites', git_push: 'externalWrites',
  publish: 'externalWrites', pwsh: 'externalWrites', release: 'externalWrites',
  http_request: 'network', web_fetch: 'network', web_search: 'network',
  read_credentials: 'credentials', write_credentials: 'credentials',
}

/**
 * The birth tools of one preset. An unknown preset falls back to the narrowest
 * `standard` set, so a name this table does not know never gains extra ability.
 * 某预设的出生工具。未知预设回退到最窄的 `standard` 集合，因此本表不认识的名称绝不获得额外能力。
 * @param preset - the dsh agent preset the session starts with. 会话启动所用的 dsh agent 预设。
 * @returns the birth tool names of that preset. 该预设的出生工具名。
 */
export function baseTools(preset: string): readonly string[] {
  return BASE_TOOLS_BY_PRESET[preset] ?? BASE_TOOLS_BY_PRESET['standard'] ?? []
}

/** Whether one tool name is a birth capability that must stay free. 某个工具名是否为必须免费的出生能力。 */
export function isBaseTool(name: string): boolean {
  return HOST_BASE_TOOLS.includes(name)
}

/**
 * List every reason an offer version may not go public; an empty list is the only
 * state that may be published. Stable codes: `author-missing`,
 * `author-not-verified`, `price-not-positive`, `compatibility-missing`,
 * `base-tool-sold:<tool>`, `permission-undeclared:<tool>`, `tool-not-registered:<tool>`.
 * 列出商品版本不可公开的全部原因；只有空列表才可公开。稳定码：`author-missing`、
 * `author-not-verified`、`price-not-positive`、`compatibility-missing`、
 * `base-tool-sold:<tool>`、`permission-undeclared:<tool>`、`tool-not-registered:<tool>`。
 * @param offer - the offer row with its author and policy facts. 带作者与政策事实的商品行。
 * @param version - the exact version to publish. 待发布的确定版本。
 * @param registeredTools - the tool names the host really registers; omitted means unchecked. 宿主真实注册的工具名；省略则不校验。
 * @returns the issues; publish only when it is empty. 问题清单；为空才可发布。
 */
export function validateOffer(
  offer: PluginOffer, version: OfferVersionSpec, registeredTools?: readonly string[],
): readonly string[] {
  return [...offerIssues(offer), ...versionIssues(version, registeredTools)]
}

/** The offer-level issues: author ownership, verification and price. 商品级问题：作者归属、认证与价格。 */
function offerIssues(offer: PluginOffer): readonly string[] {
  const issues: string[] = []
  if (offer.authorPerson.trim() === '') issues.push('author-missing')
  else if (offer.authorVerified !== true) issues.push('author-not-verified')
  if (offer.policy === undefined || offer.policy.priceVc <= 0) issues.push('price-not-positive')
  return issues
}

/** The version-level issues: compatibility, base tools, registration and permissions. 版本级问题：兼容、基础工具、注册与权限。 */
function versionIssues(version: OfferVersionSpec, registeredTools: readonly string[] | undefined): readonly string[] {
  const issues: string[] = []
  if (version.compatibility.dsh.trim() === '') issues.push('compatibility-missing')
  for (const tool of version.tools) {
    if (isBaseTool(tool.name)) issues.push(`base-tool-sold:${tool.name}`)
    if (registeredTools !== undefined && !registeredTools.includes(tool.name)) issues.push(`tool-not-registered:${tool.name}`)
  }
  return [...issues, ...permissionIssues(version)]
}

/** Report every tool whose needed permission the version does not declare. 报告版本未声明所需权限的每个工具。 */
function permissionIssues(version: OfferVersionSpec): readonly string[] {
  const issues: string[] = []
  for (const tool of version.tools) {
    const category = TOOL_PERMISSION[tool.name]
    if (category !== undefined && !declaresCategory(version.permissions, category)) {
      issues.push(`permission-undeclared:${tool.name}`)
    }
  }
  return issues
}

/** Whether the permission spec declares one category. 权限声明是否声明了某一类别。 */
function declaresCategory(permissions: PermissionSpec, category: PermissionCategory): boolean {
  if (category === 'network') return permissions.network.length > 0
  if (category === 'credentials') return permissions.credentials.length > 0
  return permissions.externalWrites || permissions.writesOutsideWorkspace
}

/**
 * Derive what a trial may do: the policy caps, the restricted workspace class and
 * the offer's tools minus the external-write, credential and publish categories.
 * The whitelist is exactly `declared tools − TRIAL_DENIED_TOOLS`; nothing else is
 * added, so a trial never gains an ability the offer did not declare.
 * 推导试用能做什么：政策上限、受限工作区类别，以及商品工具剔除外部写入、凭据与发布类之后的白名单。
 * 白名单恰好是 `声明工具 − TRIAL_DENIED_TOOLS`，不再追加任何东西，因此试用绝不获得商品未声明的能力。
 * @param policy - the offer's confirmed trial policy. 商品已确认的试用政策。
 * @param version - the exact version under trial. 受试的确定版本。
 * @returns the limits; the whitelist never grants a forbidden category. 试用限制；白名单绝不授予禁止类别。
 */
export function trialLimits(policy: OfferPolicy, version: OfferVersionSpec): TrialLimits {
  return {
    trialTokens: Math.max(0, Math.round(policy.trialTokens)),
    trialMinutes: Math.max(0, Math.round(policy.trialMinutes)),
    workspace: 'trial-restricted',
    tools: trialToolNames(version.tools),
  }
}

/** The trial tool whitelist of one version. 一个版本的试用工具白名单。 */
function trialToolNames(tools: readonly ToolRef[]): readonly string[] {
  return [...uniqueOf(tools.map(tool => tool.name).filter(name => !TRIAL_DENIED_TOOLS.includes(name)))].sort()
}

/** Deduplicate strings while keeping first-occurrence order. 去重并保留首次出现顺序。 */
function uniqueOf(values: readonly string[]): readonly string[] {
  return [...new Set(values.filter(value => value !== ''))]
}
