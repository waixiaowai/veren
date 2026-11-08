/**
 * The plugin-economy view and request vocabulary, mirrored from the mounted
 * `/game/character/api` routes: store cards and details, immutable version
 * declarations, licenses and orders, trial limits, feedback, test cases, author
 * claims and the author workbench. Field names and optionality are exactly what the
 * route handlers serialize; the UI adds no fields of its own.
 *
 * 插件经济的视图与请求词汇，与服务端已挂载的 `/game/character/api` 路由对齐：商店卡片与详情、不可变版本声明、
 * 授权与订单、试用限额、反馈、测试案例、作者声明与作者工作台。字段名与可选性和路由处理函数的序列化完全一致；
 * UI 不自行添加字段。
 *
 * @module @veren/game-ui/client/plugin-types
 */

/** One tool a version declares. 一个版本声明的工具。 */
export interface ToolFact {
  readonly name: string
}

/** One skill a version declares, as the routes echo it back. 路由回显的一个版本技能声明。 */
export interface SkillFact {
  readonly id: string
  readonly name?: string
  readonly levelSteps?: Readonly<Record<string, readonly string[]>>
  readonly budgetBp?: number
  readonly checks?: readonly string[]
}

/** The declared permission surface of one version. 一个版本声明的权限面。 */
export interface PermissionView {
  readonly writesOutsideWorkspace?: boolean
  readonly credentials?: readonly string[]
  readonly network?: readonly string[]
  readonly externalWrites?: boolean
  readonly declared?: boolean
}

/** The declared host compatibility of one version. 一个版本声明的宿主兼容性。 */
export interface CompatibilityView {
  readonly dsh?: string
}

/** One immutable version row as the routes serialize it. 路由序列化的一行不可变版本。 */
export interface VersionView {
  readonly version: string
  readonly tools: readonly ToolFact[]
  readonly skills: readonly SkillFact[]
  readonly permissions: PermissionView
  readonly compatibility: CompatibilityView
  readonly knownIssues: readonly string[]
  readonly changes: string
  readonly issues: readonly string[]
  readonly testEvidence: readonly string[]
  readonly tokenCost: number
  readonly publishedBy: string
  readonly upgradeAdvice: string
}

/** One offer as the author forms need to choose it. 作者表单选择商品所需的商品摘要。 */
export interface OfferChoice {
  readonly name: string
  readonly title: string
  readonly currentVersion: string
}

/** One store card; public and draft lists both use it. 一张商店卡片；公开列表与草稿列表共用。 */
export interface PluginCard {
  readonly name: string
  readonly title: string
  readonly summary: string
  readonly authorPerson: string
  readonly authorCredit: number
  readonly priceVc: number
  readonly trialTokens: number
  readonly trialMinutes: number
  readonly upgradeNotes: string
  readonly currentVersion: string
  readonly versionCount: number
}

/** One public offer detail. 一个公开商品详情。 */
export interface PluginDetail extends PluginCard {
  readonly knownIssues: readonly string[]
  readonly versions: readonly VersionView[]
  readonly feedbackCount: number
  readonly passingTests: number
}

/** The exact scope a license grants. 一条授权授予的精确范围。 */
export interface LicenseScope {
  readonly tools: readonly ToolFact[]
  readonly skills: readonly SkillFact[]
  readonly tokenCost: number
}

/** One license the person holds. `licenseId` may be absent on a legacy row; the UI then keys by person+offer+version. 此人持有的一条授权。旧行可能没有 `licenseId`，UI 改用 person+offer+version 作 key。 */
export interface LicenseGrant {
  readonly licenseId?: string
  readonly personId: string
  readonly offerName: string
  readonly version: string
  readonly scope: LicenseScope
  readonly orderId: string
  readonly createTime: number
}

/** One order the person placed. 此人下过的一笔订单。 */
export interface OrderView {
  readonly id: string
  readonly buyer: string
  readonly offerName: string
  readonly version: string
  readonly priceVc: number
  readonly authorPerson: string
  readonly status: string
  readonly createTime: number
}

/** What one purchase answered; `reused` is the route's alias of `alreadyOwned`. 一次购买的答复；`reused` 是路由对 `alreadyOwned` 的别名。 */
export interface PurchaseResult {
  readonly order: OrderView
  readonly license: LicenseGrant
  readonly alreadyOwned: boolean
  readonly reused: boolean
}

/** What one upgrade did. 一次升级做了什么。 */
export interface UpgradeResult {
  readonly license: LicenseGrant
  readonly paid: boolean
  readonly alreadyOwned: boolean
}

/** One trial run as the routes serialize it. 路由序列化的一次试用运行。 */
export interface TrialView {
  readonly id: string
  readonly personId: string
  readonly offerName: string
  readonly version: string
  readonly runId: string
  readonly goalId: string
  readonly workspace: string
  readonly status: string
  readonly tokens: number
  readonly durationMs: number
}

/** The bounded terms the server books for one trial. 服务端为一次试用登记的受限条款。 */
export interface TrialLimits {
  readonly tokens: number
  readonly minutes: number
  readonly workspace: string
  readonly tools: readonly string[]
}

/** One trial start answer. 一次试用启动答复。 */
export interface TrialStart {
  readonly trial: TrialView
  readonly limits: TrialLimits
}

/** The feedback kinds the server accepts. 服务端接受的反馈种类。 */
export type FeedbackKind = 'bug' | 'idea' | 'question' | 'praise'

/** One feedback report as the routes serialize it. 路由序列化的一条反馈。 */
export interface FeedbackView {
  readonly id: string
  readonly offerName: string
  readonly version: string
  readonly reporter: string
  readonly authorPerson: string
  readonly runId: string
  readonly kind: string
  readonly title: string
  readonly body: string
  readonly status: string
  readonly resolution: string
  readonly visibility: string
  readonly sharedAt: number
  readonly createTime: number
}

/** One test case as the routes serialize it; status is written only by the runner. 路由序列化的一条测试案例；状态只由运行器写入。 */
export interface TestCaseView {
  readonly id: string
  readonly offerName: string
  readonly version: string
  readonly feedbackId: string
  readonly authorPerson: string
  readonly steps: string
  readonly expected: string
  readonly actual: string
  readonly status: string
  readonly runId: string
  readonly goalId: string
  readonly createTime: number
}

/** One author claim as the routes serialize it. 路由序列化的一条作者声明。 */
export interface ClaimView {
  readonly packageName: string
  readonly personId: string
  readonly status: string
  readonly evidence: string
  readonly verifiedBy: string
  readonly verifiedAt: number
}

/** One workbench offer with its sales totals. 一个工作台商品及其销售合计。 */
export interface WorkbenchOffer {
  readonly name: string
  readonly title: string
  readonly status: string
  readonly currentVersion: string
  readonly priceVc: number
  readonly salesCount: number
  readonly revenueVc: number
}

/** One order the author received. 作者收到的一笔订单。 */
export interface AuthorOrder {
  readonly id: string
  readonly buyer: string
  readonly offerName: string
  readonly version: string
  readonly priceVc: number
}

/** Everything one author reads from the workbench. 一位作者从工作台读到的全部内容。 */
export interface AuthorWorkbench {
  readonly personId: string
  readonly offers: readonly WorkbenchOffer[]
  readonly versions: readonly VersionView[]
  readonly orders: readonly AuthorOrder[]
  readonly revenueVc: number
  readonly trials: readonly TrialView[]
  readonly openFeedback: readonly FeedbackView[]
  readonly testCases: readonly TestCaseView[]
  readonly pendingOwner: readonly string[]
}

/** One offer as the author commands answer it. 作者命令答复的一个商品。 */
export interface OfferView {
  readonly name: string
  readonly title: string
  readonly summary: string
  readonly authorPerson: string
  readonly status: string
  readonly priceVc: number
  readonly trialTokens: number
  readonly trialMinutes: number
  readonly upgradeNotes: string
  readonly currentVersion: string
}

/** The requests the plugin-economy commands send; see `plugin-requests.ts`. 插件经济命令发送的请求；见 `plugin-requests.ts`。 */
export type {
  FeedbackRequest, PublishOfferRequest, PurchaseRequest, TestCaseRequest, VersionRequest,
} from './plugin-requests.ts'
