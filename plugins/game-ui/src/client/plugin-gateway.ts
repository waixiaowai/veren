/**
 * The plugin-economy seam: one interface over the frozen character routes, so the
 * store and author surfaces never see transport details and the HTTP adapter is the
 * only place that knows the wire format. A refusal is a `PluginGatewayError` that
 * keeps the server's stable code verbatim.
 *
 * 插件经济接缝：冻结角色路由之上的一个接口，使商店与作者界面看不到传输细节，HTTP 适配器是唯一知道线格式的地方。
 * 拒绝是保留服务端稳定错误码原样的 `PluginGatewayError`。
 *
 * @module @veren/game-ui/client/plugin-gateway
 */

import type {
  AuthorWorkbench, ClaimView, FeedbackRequest, FeedbackView, LicenseGrant, OfferView, OrderView, PluginCard,
  PluginDetail, PublishOfferRequest, PurchaseRequest, PurchaseResult, TestCaseRequest, TestCaseView, TrialStart,
  UpgradeResult, VersionRequest, VersionView,
} from './plugin-types.ts'

/** Every stable refusal code the plugin routes answer with. 插件路由答复的全部稳定拒绝码。 */
export type PluginErrorCode =
  | 'GAME_NOT_FOUND'
  | 'GAME_INVALID_INPUT'
  | 'GAME_NOT_OWNER'
  | 'GAME_FORBIDDEN'
  | 'GAME_CONFLICT'
  | 'GAME_INSUFFICIENT_FUNDS'
  | 'GAME_RULE_REFUSED'
  | 'GAME_IDEMPOTENCY_MISMATCH'
  | 'GAME_TRIAL_UNAVAILABLE'
  | 'GAME_NOT_INSTALLED'
  | 'GAME_CLIENT'

/** One refusal with the server's stable code. 一个携带服务端稳定错误码的拒绝。 */
export class PluginGatewayError extends Error {
  /**
   * @param code - the stable refusal code.
   * @param message - the server's human-readable reason.
   * @param details - the machine-readable facts the server attached.
   */
  constructor(readonly code: PluginErrorCode, message: string, readonly details: Readonly<Record<string, string>> = {}) {
    super(message)
    this.name = 'PluginGatewayError'
  }
}

/** The plugin-economy gateway the store and author surfaces read. 商店与作者界面读取的插件经济网关。 */
export interface PluginGateway {
  /** Every public offer card. 全部公开商品卡片。 */
  listOffers(): Promise<readonly PluginCard[]>
  /** The drafts the bound person may manage. 绑定人可管理的草稿。 */
  listDrafts(): Promise<readonly PluginCard[]>
  /** One public offer detail. 一个公开商品详情。 */
  detail(offerName: string): Promise<PluginDetail>
  /** The bound person's licenses. 绑定人的授权。 */
  licenses(): Promise<readonly LicenseGrant[]>
  /** The bound person's orders. 绑定人的订单。 */
  orders(): Promise<readonly OrderView[]>
  /** One author's aggregate workbench. 一位作者的工作台聚合。 */
  workbench(): Promise<AuthorWorkbench>
  /** Start one bounded trial of the current version. 启动当前版本的一次受限试用。 */
  trial(offerName: string): Promise<TrialStart>
  /** Buy one exact version. 购买一个精确版本。 */
  buy(input: PurchaseRequest): Promise<PurchaseResult>
  /** Upgrade one bought plugin to another version. 把一个已购插件升级到另一版本。 */
  upgrade(input: PurchaseRequest): Promise<UpgradeResult>
  /** Put one offer on sale with its policy. 用一个商品的政策把它上架。 */
  publish(input: PublishOfferRequest): Promise<OfferView>
  /** Publish one immutable new version. 发布一个不可变新版本。 */
  publishVersion(input: VersionRequest): Promise<VersionView>
  /** Delist one offer, keeping every license. 下架一个商品，保留全部授权。 */
  delist(offerName: string): Promise<OfferView>
  /** Declare authorship of one installed package. 声明一个已安装包的作者身份。 */
  claim(offerName: string, evidence: string): Promise<ClaimView>
  /** Report one problem; private unless explicitly published. 报告一个问题；除非显式公开否则私有。 */
  submitFeedback(input: FeedbackRequest): Promise<FeedbackView>
  /** Acknowledge one report as its verified author. 作为已认证作者确认一条反馈。 */
  ackFeedback(feedbackId: string, resolution?: string): Promise<FeedbackView>
  /** Resolve one report; the server needs a passing test case. 解决一条反馈；服务端要求存在通过的测试案例。 */
  resolveFeedback(feedbackId: string, resolution?: string): Promise<FeedbackView>
  /** Close one report. 关闭一条反馈。 */
  closeFeedback(feedbackId: string, resolution?: string): Promise<FeedbackView>
  /** Write one draft test case. 写一条草稿测试案例。 */
  createTestCase(input: TestCaseRequest): Promise<TestCaseView>
  /** Start one real run for a test case through the runner port. 经运行器端口为一个测试案例启动真实运行。 */
  runTestCase(testCaseId: string): Promise<TestCaseView>
}
