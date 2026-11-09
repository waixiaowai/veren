/**
 * The plugin-economy book: one façade over the projection, author commands, store reads
 * and orders, so the character service exposes one `plugins` surface and the route table
 * stays declarative. The book owns the facts port; wiring the real host adapter later is
 * one setter call, not a rewrite.
 *
 * 插件经济簿：投影、作者命令、商店读取与订单之上的一个门面，使角色服务只暴露一个 `plugins` 面，路由表保持声明式。
 * 本簿持有事实端口；稍后接真实宿主适配器只是一次 setter 调用，而不是重写。
 *
 * @module @veren/game-character/plugin-economy
 */

import { randomUUID } from 'node:crypto'
import type { PackageSnapshot } from '@veren/game-domain'
import type { Principal } from './principal.ts'
import type { PluginFactsPort } from './plugin-facts.ts'
import { EmptyPluginFacts } from './plugin-facts.ts'
import { declareClaim, verifyClaim, type ClaimView } from './plugin-claims.ts'
import { delistOffer, publishOffer, publishVersion, type OfferView, type VersionInput } from './plugin-publishing.ts'
import {
  draftsFor, observationFactOf, offerDetail, publicOffers, refreshDrafts,
  type PluginCard, type PluginDetail, type RefreshReport, type VersionView,
} from './plugin-drafts.ts'
import {
  licensesOf, ordersOf, purchase, upgrade,
  type LicenseGrant, type OrderView, type PluginPurchaseResult, type UpgradeResult,
} from './plugin-orders.ts'
import { actOnFeedback, reportFeedback, type FeedbackAction, type FeedbackInput, type FeedbackView } from './plugin-feedback.ts'
import {
  privateFeedbackOf, publicFeedbackOf, shareFeedback, type FeedbackReader, type PublicFeedbackView,
} from './plugin-feedback-access.ts'
import type { RunFactPort } from './run-facts.ts'
import { createTestCase, reportTestCaseOutcome, startTestCaseRun, testCasesOf, type TestCaseInput, type TestCaseOutcome, type TestCaseView } from './plugin-testcases.ts'
import {
  reportTrialOutcome, startTrial, trialsOf,
  type PluginRunKind, type TrialLimits, type TrialOutcome, type TrialRunnerInput, type TrialRunnerPort, type TrialView,
} from './plugin-trials.ts'
import { workbenchOf, type AuthorWorkbench } from './plugin-workbench.ts'
import { refuse } from './errors.ts'
import type { PluginSnapshotPort } from './plugin-snapshot-store.ts'
import type { OfferPolicy } from './plugin-rules.ts'
import type { AtomicWriter } from './tx.ts'

/** The dependencies one plugin-economy book holds. 一本插件经济簿持有的依赖。 */
export interface PluginEconomyOptions {
  readonly facts?: PluginFactsPort
  readonly trialRunner?: TrialRunnerPort
  readonly runFacts?: RunFactPort
  /** The snapshot port published versions are captured through. 已发布版本经其抓取的快照端口。 */
  readonly snapshots?: PluginSnapshotPort
  readonly now?: () => number
  readonly newId?: (prefix: string) => string
}

/** The plugin-economy book over one atomic writer. 建在一个原子写入器上的插件经济簿。 */
export class PluginEconomyBook {
  private factsValue: PluginFactsPort
  private trialRunnerValue: TrialRunnerPort | undefined
  private readonly runFactsValue: RunFactPort | undefined
  private readonly snapshotsValue: PluginSnapshotPort | undefined
  private readonly writer: AtomicWriter
  private readonly now: () => number
  private readonly newId: (prefix: string) => string

  /**
   * @param writer - the atomic writer over the character database.
   * @param options - the facts port, the trial runner port, clock and id factory.
   */
  constructor(writer: AtomicWriter, options: PluginEconomyOptions = {}) {
    this.writer = writer
    this.factsValue = options.facts ?? new EmptyPluginFacts()
    this.trialRunnerValue = options.trialRunner
    this.runFactsValue = options.runFacts
    this.snapshotsValue = options.snapshots
    this.now = options.now ?? Date.now
    this.newId = options.newId ?? (prefix => `${prefix}_${randomUUID()}`)
    // The runner reads these methods off the book and may call them detached from it, so the
    // frozen seam is bound here instead of relying on a receiver the caller may not keep.
    // 运行器会从本簿读取这些方法并可能脱离对象调用，因此冻结接缝在这里绑定，而不是依赖调用方保留的接收者。
    this.usePluginFacts = this.usePluginFacts.bind(this)
    this.useTrialRunner = this.useTrialRunner.bind(this)
    this.refreshDrafts = this.refreshDrafts.bind(this)
    this.licensesOf = this.licensesOf.bind(this)
    this.reportTrialOutcome = this.reportTrialOutcome.bind(this)
    this.reportTestCaseOutcome = this.reportTestCaseOutcome.bind(this)
    this.startTrial = this.startTrial.bind(this)
    this.startTestCaseRun = this.startTestCaseRun.bind(this)
    this.ensureSnapshot = this.ensureSnapshot.bind(this)
    this.snapshotOf = this.snapshotOf.bind(this)
    this.snapshotsOf = this.snapshotsOf.bind(this)
  }

  /** Capture one published version, or return the immutable snapshot already stored. 抓取一个已发布版本，或返回已存的不可变快照。 */
  async ensureSnapshot(offer: string, version: string): Promise<PackageSnapshot> {
    return await this.snapshotPort().ensureSnapshot(offer, version, 'system')
  }

  /** Read one stored version snapshot, or undefined when it was never captured. 读一个已存版本快照；从未抓取时为空。 */
  async snapshotOf(offer: string, version: string): Promise<PackageSnapshot | undefined> {
    return await this.snapshotPort().snapshotOf(offer, version)
  }

  /** List the stored version snapshots of one offer. 列出一个商品的已存版本快照。 */
  async snapshotsOf(offer: string): Promise<readonly PackageSnapshot[]> {
    return await this.snapshotPort().snapshotsOf(offer)
  }

  /** The wired snapshot port; publishing and the runner seam must never invent one. 已接线的快照端口；发布与运行器接缝绝不自己编一个。 */
  private snapshotPort(): PluginSnapshotPort {
    if (this.snapshotsValue === undefined) {
      throw refuse('GAME_SNAPSHOT_UNAVAILABLE', 'this deployment wired no snapshot port', { reason: 'snapshot-port-unwired' })
    }
    return this.snapshotsValue
  }

  /** Replace the host facts port, which is how the real adapter gets wired. 替换宿主事实端口——真实适配器就这样接线。 */
  usePluginFacts(port: PluginFactsPort): void {
    this.factsValue = port
  }

  /** Replace the real trial runner port; without it trials refuse with 503. 替换真实试用运行器端口；没有它试用以 503 拒绝。 */
  useTrialRunner(port: TrialRunnerPort): void {
    this.trialRunnerValue = port
  }

  /** Read and apply one host snapshot as draft offers. 读取并应用一份宿主快照为草稿商品。 */
  async refreshDrafts(): Promise<RefreshReport> {
    return await refreshDrafts({ writer: this.writer, facts: this.factsValue, now: this.now })
  }

  /** List public offers. 列出公开商品。 */
  async publicOffers(): Promise<readonly PluginCard[]> {
    return await publicOffers({ writer: this.writer, facts: this.factsValue, now: this.now })
  }

  /** Read one public offer detail. 读一个公开商品详情。 */
  async offerDetail(name: string): Promise<PluginDetail> {
    return await offerDetail({ writer: this.writer, facts: this.factsValue, now: this.now }, name)
  }

  /** List the drafts one principal may manage. 列出某主体可管理的草稿。 */
  async draftsFor(principal: Pick<Principal, 'personId' | 'canActForAny'>): Promise<readonly PluginCard[]> {
    return await draftsFor({ writer: this.writer, facts: this.factsValue, now: this.now }, principal)
  }

  /** Read one host observation entry, used by author previews. 读一条宿主观察事实，供作者预览。 */
  async observationOf(name: string) {
    return await observationFactOf({ writer: this.writer, facts: this.factsValue, now: this.now }, name)
  }

  /** Declare authorship of one installed package. 声明一个已安装包的作者身份。 */
  async declareClaim(actor: string, packageName: string, requestId: string, evidence: string): Promise<ClaimView> {
    return await declareClaim(this.authorDeps(), actor, packageName, requestId, evidence)
  }

  /** Verify one claim as the operator. 以 operator 身份认证一条声明。 */
  async verifyClaim(operator: string, packageName: string, requestId: string): Promise<{ readonly claim: ClaimView; readonly offerStatus: string }> {
    return await verifyClaim(this.authorDeps(), operator, packageName, requestId)
  }

  /** Publish one immutable version as the verified author. 作为已认证作者发布一个不可变版本。 */
  async publishVersion(actor: string, packageName: string, requestId: string, input: VersionInput): Promise<VersionView> {
    return await publishVersion(this.authorDeps(), actor, packageName, requestId, input)
  }

  /** Publish one offer with its policy. 以政策发布一个商品。 */
  async publishOffer(actor: string, packageName: string, version: string, requestId: string, policy: OfferPolicy): Promise<OfferView> {
    return await publishOffer(this.authorDeps(), actor, packageName, version, requestId, policy)
  }

  /** Delist one offer, keeping every license. 下架一个商品，保留全部授权。 */
  async delistOffer(actor: string, packageName: string, requestId: string): Promise<OfferView> {
    return await delistOffer(this.authorDeps(), actor, packageName, requestId)
  }

  /** Buy one exact version. 购买一个精确版本。 */
  async purchase(buyer: string, offerName: string, version: string, requestId: string): Promise<PluginPurchaseResult> {
    return await purchase(this.orderDeps(), buyer, offerName, version, requestId)
  }

  /** List one person's licenses. 列出某人的授权。 */
  async licensesOf(personId: string): Promise<readonly LicenseGrant[]> {
    return await licensesOf(this.orderDeps(), personId)
  }

  /** List one person's orders. 列出某人的订单。 */
  async ordersOf(buyer: string): Promise<readonly OrderView[]> {
    return await ordersOf(this.orderDeps(), buyer)
  }

  /** Upgrade one bought plugin, keeping the old license. 升级一个已购插件，保留旧授权。 */
  async upgrade(buyer: string, offerName: string, version: string, requestId: string): Promise<UpgradeResult> {
    return await upgrade(this.orderDeps(), buyer, offerName, version, requestId)
  }

  /** Start one bounded trial run through the injected runner port. 通过注入的运行器端口启动一次受限试用。 */
  async startTrial(personId: string, offerName: string, requestId: string, version = ''): Promise<{ readonly trial: TrialView; readonly limits: TrialLimits }> {
    return await startTrial(this.trialDeps(), personId, offerName, requestId, version)
  }

  /** Record one terminal trial outcome the runner reported; safe to repeat. 记录运行器回报的试用终局结果；可重复调用。 */
  async reportTrialOutcome(outcome: TrialOutcome): Promise<void> {
    await reportTrialOutcome({ writer: this.writer, now: this.now }, outcome)
  }

  /** List one person's trials. 列出某人的试用。 */
  async trialsOf(personId: string): Promise<readonly TrialView[]> {
    return await trialsOf(this.trialDeps(), personId)
  }

  /** Report one problem against an offer version. 针对一个商品版本报告问题。 */
  async reportFeedback(reporter: string, input: FeedbackInput, requestId: string): Promise<FeedbackView> {
    return await reportFeedback(this.feedbackDeps(), reporter, input, requestId)
  }

  /** Read one private report as its reporter, the offer's verified author or the operator. 以报告者、商品已认证作者或操作者身份读一条私有反馈。 */
  async feedbackFor(reader: FeedbackReader, feedbackId: string): Promise<FeedbackView> {
    return await privateFeedbackOf(this.writer.source.manager, feedbackId, reader)
  }

  /** Share one report publicly as its reporter, idempotently. 由报告者幂等地公开一条反馈。 */
  async shareFeedback(reporter: string, feedbackId: string, requestId: string): Promise<FeedbackView> {
    return await shareFeedback({ writer: this.writer, now: this.now }, reporter, feedbackId, requestId)
  }

  /** List one offer's public reports without run identity. 列出一个商品的公开反馈，不含运行身份。 */
  async publicFeedback(offerName: string): Promise<readonly PublicFeedbackView[]> {
    return await publicFeedbackOf(this.writer.source.manager, offerName)
  }

  /** Acknowledge, resolve or close one report as its verified author. 作为已认证作者确认、解决或关闭一条反馈。 */
  async actOnFeedback(actor: string, feedbackId: string, action: FeedbackAction, requestId: string, resolution = ''): Promise<FeedbackView> {
    return await actOnFeedback(this.feedbackDeps(), actor, feedbackId, action, requestId, resolution)
  }

  /** Write one draft test case as the author or the feedback reporter. 作为作者或反馈报告者写一个草稿测试案例。 */
  async createTestCase(actor: string, input: TestCaseInput, requestId: string): Promise<TestCaseView> {
    return await createTestCase(this.testCaseDeps(), actor, input, requestId)
  }

  /** Start one real run for a test case as its verified author, through the runner port. 作为已认证作者经运行器端口为一个测试案例启动真实运行。 */
  async startTestCaseRun(actor: string, testCaseId: string, requestId: string): Promise<TestCaseView> {
    return await startTestCaseRun(this.testCaseDeps(), actor, testCaseId, requestId)
  }

  /** Record one terminal test-case outcome the runner reported; safe to repeat. 记录运行器回报的案例终局结果；可重复调用。 */
  async reportTestCaseOutcome(outcome: TestCaseOutcome): Promise<void> {
    await reportTestCaseOutcome({ writer: this.writer, now: this.now }, outcome)
  }

  /** List one offer's test cases. 列出一个商品的测试案例。 */
  async testCasesOf(offerName: string): Promise<readonly TestCaseView[]> {
    return await testCasesOf(this.testCaseDeps(), offerName)
  }

  /** Aggregate one author's own workbench. 聚合一位作者自己的工作台。 */
  async workbenchOf(personId: string): Promise<AuthorWorkbench> {
    return await workbenchOf({ writer: this.writer }, personId)
  }

  /** The author-command dependencies. 作者命令的依赖。 */
  private authorDeps() {
    return {
      writer: this.writer, now: this.now, newId: this.newId,
      ...this.snapshotsValue === undefined ? {} : { snapshots: this.snapshotsValue },
    }
  }

  /** The order dependencies. 订单的依赖。 */
  private orderDeps() {
    return { writer: this.writer, now: this.now, newId: this.newId }
  }

  /** The trial dependencies. 试用的依赖。 */
  private trialDeps() {
    return {
      writer: this.writer, now: this.now, newId: this.newId,
      ...this.trialRunnerValue === undefined ? {} : { runner: this.trialRunnerValue },
      ...this.snapshotsValue === undefined ? {} : { snapshots: this.snapshotsValue },
      licensesOf: (personId: string) => this.licensesOf(personId),
    }
  }

  /** The feedback dependencies. 反馈的依赖。 */
  private feedbackDeps() {
    return {
      writer: this.writer, now: this.now, newId: this.newId,
      ...this.runFactsValue === undefined ? {} : { runFacts: this.runFactsValue },
    }
  }

  /** The test-case dependencies. 测试案例的依赖。 */
  private testCaseDeps() {
    return { writer: this.writer, now: this.now, newId: this.newId, ...this.trialRunnerValue === undefined ? {} : { runner: this.trialRunnerValue } }
  }
}

export type {
  AuthorWorkbench, ClaimView, FeedbackAction, FeedbackInput, FeedbackReader, FeedbackView, LicenseGrant, OfferPolicy, OfferView, PublicFeedbackView,
  OrderView, PluginCard, PluginDetail, PluginPurchaseResult, RefreshReport, TestCaseInput, TestCaseView, TrialLimits,
  PluginRunKind, TestCaseOutcome, TrialOutcome, TrialRunnerInput, TrialRunnerPort, TrialView, UpgradeResult, VersionInput,
}
