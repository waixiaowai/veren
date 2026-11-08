/**
 * The in-memory gateway the UI tests inject through `createGateway`. It enforces the
 * same rules the mounted routes enforce (public-only listable detail, verified author
 * for publishing and resolving, de-duplicated feedback, no local pass/fail), so a UI
 * test proves behavior instead of a mock returning whatever it likes. Production
 * never uses this class.
 *
 * UI 测试经 `createGateway` 注入的内存网关。它执行与已挂载路由相同的规则（只有公开商品可读取详情、发布与解决需要
 * 已认证作者、反馈去重、不在本地判定 pass/fail），因此 UI 测试证明的是行为而不是“mock 想返回什么就返回什么”。
 * 生产绝不使用本类。
 *
 * @module @veren/game-ui/client/plugin-stub
 */

import { PluginGatewayError, type PluginGateway } from './plugin-gateway.ts'
import { createStubState, detailOf, OfferCardOf, workbenchOf, type StubOffer, type StubState } from './plugin-stub-data.ts'
import { newestOf, offerViewOf, requireOffer, requireOnSale, transition, verifyAuthor, verifyOfferAuthor } from './plugin-stub-rules.ts'
import type {
  AuthorWorkbench, ClaimView, FeedbackRequest, FeedbackView, LicenseGrant, OfferView, OrderView, PluginCard,
  PluginDetail, PublishOfferRequest, PurchaseRequest, PurchaseResult, TestCaseRequest, TestCaseView, TrialStart,
  UpgradeResult, VersionRequest, VersionView,
} from './plugin-types.ts'

/** The Phase-B test double over one session person's fixture state. 一个会话人物夹具状态之上的 Phase-B 测试替身。 */
export class PluginStubGateway implements PluginGateway {
  /** @param state - the mutable fixture state, normally fresh per mount. 可变夹具状态，通常每次挂载一份新的。 */
  constructor(private readonly state: StubState = createStubState('person_a')) {}

  /** @param personId - the bound player. 绑定的玩家。 */
  static forPerson(personId: string): PluginStubGateway {
    return new PluginStubGateway(createStubState(personId))
  }

  async listOffers(): Promise<readonly PluginCard[]> {
    return this.state.offers.filter(offer => offer.status === 'public').map(OfferCardOf)
  }

  async listDrafts(): Promise<readonly PluginCard[]> {
    return this.state.offers
      .filter(offer => offer.authorPerson === this.state.personId && (offer.status === 'draft' || offer.status === 'pending-owner'))
      .map(OfferCardOf)
  }

  async detail(offerName: string): Promise<PluginDetail> {
    const detail = detailOf(this.state, offerName)
    if (detail === undefined) throw new PluginGatewayError('GAME_NOT_FOUND', `no public plugin ${offerName}`)
    return detail
  }

  async licenses(): Promise<readonly LicenseGrant[]> {
    return this.state.licenses
  }

  async orders(): Promise<readonly OrderView[]> {
    return this.state.orders
  }

  async workbench(): Promise<AuthorWorkbench> {
    return workbenchOf(this.state, this.state.personId)
  }

  async trial(offerName: string): Promise<TrialStart> {
    const offer = requireOnSale(this.state, offerName)
    const limits = {
      tokens: offer.trialTokens, minutes: offer.trialMinutes, workspace: `trials/${this.state.personId}/${offer.name}`,
      tools: (newestOf(this.state, offerName)?.tools ?? []).map(tool => tool.name),
    }
    const row = {
      id: this.state.nextId('trial'), personId: this.state.personId, offerName: offer.name, version: offer.currentVersion,
      runId: this.state.nextId('run'), goalId: this.state.nextId('goal'), workspace: limits.workspace,
      status: 'running', tokens: 0, durationMs: 0,
    }
    this.state.trials.push(row)
    return { trial: row, limits }
  }

  async buy(input: PurchaseRequest): Promise<PurchaseResult> {
    const offer = requireOnSale(this.state, input.offerName)
    if (!(this.state.versions[offer.name] ?? []).some(version => version.version === input.version)) {
      throw new PluginGatewayError('GAME_NOT_FOUND', `plugin ${offer.name} has no version ${input.version}`)
    }
    verifyOfferAuthor(this.state, offer)
    const existing = this.state.licenses.find(license => license.offerName === offer.name && license.version === input.version)
    if (existing !== undefined) return { order: this.orderFor(existing), license: existing, alreadyOwned: true, reused: true }
    const order: OrderView = {
      id: this.state.nextId('order'), buyer: this.state.personId, offerName: offer.name, version: input.version,
      priceVc: offer.priceVc, authorPerson: offer.authorPerson, status: 'paid', createTime: this.state.orders.length + 1,
    }
    const license = this.grantOf(offer, input.version, order.id)
    this.state.orders.push(order)
    this.state.licenses.push(license)
    return { order, license, alreadyOwned: false, reused: false }
  }

  async upgrade(input: PurchaseRequest): Promise<UpgradeResult> {
    const offer = requireOnSale(this.state, input.offerName)
    if (!(this.state.versions[offer.name] ?? []).some(version => version.version === input.version)) {
      throw new PluginGatewayError('GAME_NOT_FOUND', `plugin ${offer.name} has no version ${input.version}`)
    }
    const current = this.state.licenses.find(license => license.offerName === offer.name)
    if (current === undefined) throw new PluginGatewayError('GAME_NOT_OWNER', `${this.state.personId} owns no license of ${offer.name}`)
    const existing = this.state.licenses.find(license => license.offerName === offer.name && license.version === input.version)
    if (existing !== undefined) return { license: existing, paid: false, alreadyOwned: true }
    const license = this.grantOf(offer, input.version, this.state.nextId('order'))
    this.state.licenses.push(license)
    return { license, paid: false, alreadyOwned: false }
  }

  async publish(input: PublishOfferRequest): Promise<OfferView> {
    const offer = requireOffer(this.state, input.offerName)
    verifyAuthor(this.state, offer)
    if (input.priceVc <= 0 || input.trialTokens <= 0 || input.trialMinutes <= 0 || input.upgradeNotes.trim() === '') {
      throw new PluginGatewayError('GAME_RULE_REFUSED', `offer ${offer.name} cannot go public`)
    }
    const chosen = input.version.trim() === '' ? newestOf(this.state, offer.name)?.version ?? '' : input.version.trim()
    if (chosen === '' || !(this.state.versions[offer.name] ?? []).some(version => version.version === chosen)) {
      throw new PluginGatewayError('GAME_RULE_REFUSED', `version ${chosen} of ${offer.name} does not exist`)
    }
    const next: StubOffer = {
      ...offer, status: 'public', priceVc: input.priceVc, trialTokens: input.trialTokens,
      trialMinutes: input.trialMinutes, upgradeNotes: input.upgradeNotes, currentVersion: chosen,
    }
    this.replaceOffer(next)
    return offerViewOf(next)
  }

  async publishVersion(input: VersionRequest): Promise<VersionView> {
    const offer = requireOffer(this.state, input.offerName)
    verifyAuthor(this.state, offer)
    if (input.version.trim() === '') throw new PluginGatewayError('GAME_INVALID_INPUT', 'a version needs a version string')
    if ((this.state.versions[offer.name] ?? []).some(version => version.version === input.version)) {
      throw new PluginGatewayError('GAME_CONFLICT', `version ${input.version} of ${offer.name} already exists`)
    }
    const view: VersionView = {
      version: input.version, tools: input.tools.map(name => ({ name })), skills: [],
      permissions: { ...input.permissions, declared: true }, compatibility: { dsh: input.compatibility },
      knownIssues: input.knownIssues, changes: input.changes, issues: input.issues, testEvidence: input.testEvidence,
      tokenCost: input.tokenCost ?? 0, publishedBy: this.state.personId, upgradeAdvice: input.upgradeAdvice,
    }
    this.state.versions[offer.name] = [view, ...(this.state.versions[offer.name] ?? [])]
    this.replaceOffer({ ...offer, currentVersion: input.version, versionCount: offer.versionCount + 1 })
    return view
  }

  async delist(offerName: string): Promise<OfferView> {
    const offer = requireOffer(this.state, offerName)
    verifyAuthor(this.state, offer)
    if (offer.status !== 'public' && offer.status !== 'delisted') {
      throw new PluginGatewayError('GAME_CONFLICT', `offer ${offerName} is ${offer.status}, not on sale`)
    }
    const next: StubOffer = { ...offer, status: 'delisted' }
    this.replaceOffer(next)
    return offerViewOf(next)
  }

  async claim(offerName: string, evidence: string): Promise<ClaimView> {
    requireOffer(this.state, offerName)
    if (evidence.trim() === '') throw new PluginGatewayError('GAME_INVALID_INPUT', 'evidence is required')
    const verified = this.state.claims.find(claim => claim.packageName === offerName && claim.status === 'verified')
    if (verified !== undefined && verified.personId !== this.state.personId) {
      throw new PluginGatewayError('GAME_NOT_OWNER', `${offerName} already has a verified author`)
    }
    const claim: ClaimView = {
      packageName: offerName, personId: this.state.personId, status: 'pending', evidence, verifiedBy: '', verifiedAt: 0,
    }
    const index = this.state.claims.findIndex(candidate => candidate.packageName === offerName)
    if (index < 0) this.state.claims.push(claim)
    else this.state.claims[index] = claim
    return claim
  }

  async submitFeedback(input: FeedbackRequest): Promise<FeedbackView> {
    requireOffer(this.state, input.offerName)
    if (input.runId.trim() === '') throw new PluginGatewayError('GAME_INVALID_INPUT', 'runId is required')
    if (input.title.trim() === '') throw new PluginGatewayError('GAME_INVALID_INPUT', 'title is required')
    const duplicate = this.state.feedback.find(row => row.offerName === input.offerName && row.version === input.version
      && row.reporter === this.state.personId && row.runId === input.runId)
    if (duplicate !== undefined) return duplicate
    const author = requireOffer(this.state, input.offerName).authorPerson
    const row: FeedbackView = {
      id: this.state.nextId('feedback'), offerName: input.offerName, version: input.version, reporter: this.state.personId,
      authorPerson: author, runId: input.runId, kind: input.kind, title: input.title, body: input.body,
      status: 'open', resolution: '', visibility: input.isPublic ? 'public' : 'private',
      sharedAt: input.isPublic ? 1 : 0, createTime: this.state.feedback.length + 1,
    }
    this.state.feedback.push(row)
    return row
  }

  async ackFeedback(feedbackId: string, resolution = ''): Promise<FeedbackView> {
    return transition(this.state, feedbackId, 'ack', resolution)
  }

  async resolveFeedback(feedbackId: string, resolution = ''): Promise<FeedbackView> {
    return transition(this.state, feedbackId, 'resolve', resolution)
  }

  async closeFeedback(feedbackId: string, resolution = ''): Promise<FeedbackView> {
    return transition(this.state, feedbackId, 'close', resolution)
  }

  async createTestCase(input: TestCaseRequest): Promise<TestCaseView> {
    const offer = requireOffer(this.state, input.offerName)
    if (offer.authorPerson !== this.state.personId) {
      const feedback = input.feedbackId === undefined ? undefined : this.state.feedback.find(row => row.id === input.feedbackId)
      if (feedback === undefined || feedback.reporter !== this.state.personId) {
        throw new PluginGatewayError('GAME_NOT_OWNER', `${this.state.personId} may not write a case for ${offer.name}`)
      }
    } else {
      verifyAuthor(this.state, offer)
    }
    if (input.steps.trim() === '' || input.expected.trim() === '') {
      throw new PluginGatewayError('GAME_INVALID_INPUT', 'steps and expected are required')
    }
    const row: TestCaseView = {
      id: this.state.nextId('testcase'), offerName: offer.name, version: input.version,
      feedbackId: input.feedbackId ?? '', authorPerson: this.state.personId, steps: input.steps, expected: input.expected,
      actual: '', status: 'draft', runId: '', goalId: '', createTime: this.state.tests.length + 1,
    }
    this.state.tests.push(row)
    return row
  }

  async runTestCase(testCaseId: string): Promise<TestCaseView> {
    const row = this.state.tests.find(candidate => candidate.id === testCaseId)
    if (row === undefined) throw new PluginGatewayError('GAME_NOT_FOUND', `no test case ${testCaseId}`)
    verifyAuthor(this.state, requireOffer(this.state, row.offerName))
    const running: TestCaseView = { ...row, status: 'running', runId: row.runId === '' ? this.state.nextId('run') : row.runId }
    this.state.tests[this.state.tests.indexOf(row)] = running
    return running
  }

  /** Replace one offer row in state. 在状态中替换一行商品。 */
  private replaceOffer(offer: StubOffer): void {
    const index = this.state.offers.findIndex(candidate => candidate.name === offer.name)
    if (index >= 0) this.state.offers[index] = offer
  }

  /** The order belonging to one license. 某条授权对应的订单。 */
  private orderFor(license: LicenseGrant): OrderView {
    return this.state.orders.find(order => order.id === license.orderId) ?? {
      id: license.orderId, buyer: this.state.personId, offerName: license.offerName, version: license.version,
      priceVc: 0, authorPerson: '', status: 'paid', createTime: license.createTime,
    }
  }

  /** Grant one version of one offer to the bound person. 向绑定人授予某商品某版本。 */
  private grantOf(offer: StubOffer, version: string, orderId: string): LicenseGrant {
    const declared = (this.state.versions[offer.name] ?? []).find(candidate => candidate.version === version)
    return {
      licenseId: this.state.nextId('license'), personId: this.state.personId, offerName: offer.name, version, orderId,
      scope: { tools: declared?.tools ?? [], skills: declared?.skills ?? [], tokenCost: declared?.tokenCost ?? 0 },
      createTime: this.state.licenses.length + 1,
    }
  }
}
