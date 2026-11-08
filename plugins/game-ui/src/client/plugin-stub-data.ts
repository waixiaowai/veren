/**
 * The structured fixtures the UI tests inject through the gateway seam. They mirror
 * the mounted route vocabulary exactly: store cards, immutable versions, licenses,
 * orders, trials, feedback, test cases, claims and the author workbench. This file
 * is test-support only; the production panel reads the real HTTP gateway.
 *
 * UI 测试经网关接缝注入的结构化夹具。它们与已挂载路由的词汇完全一致：商店卡片、不可变版本、授权、订单、
 * 试用、反馈、测试案例、声明与作者工作台。本文件只是测试支持；生产面板读取真实 HTTP 网关。
 *
 * @module @veren/game-ui/client/plugin-stub-data
 */

import type {
  AuthorWorkbench, ClaimView, FeedbackView, LicenseGrant, OrderView, PluginCard, PluginDetail, TrialView, TestCaseView,
  VersionView,
} from './plugin-types.ts'

/** One internal offer as the stub stores it, public card plus lifecycle status. 桩内部存储的商品：公开卡片加生命周期状态。 */
export interface StubOffer extends PluginCard {
  readonly status: string
}

/** The mutable state one stub gateway owns. 一个桩网关拥有的可变状态。 */
export interface StubState {
  readonly personId: string
  readonly offers: StubOffer[]
  readonly versions: Record<string, VersionView[]>
  readonly feedback: FeedbackView[]
  readonly tests: TestCaseView[]
  readonly licenses: LicenseGrant[]
  readonly orders: OrderView[]
  readonly trials: TrialView[]
  readonly claims: ClaimView[]
  /** Monotonic id source for new rows. 新行的单调 id 来源。 */
  readonly nextId: (prefix: string) => string
}

/** One version declaration in fixture form. 夹具形态的版本声明。 */
function versionOf(version: string, fields: Partial<VersionView> = {}): VersionView {
  return {
    version, tools: [{ name: 'demo_assemble' }], skills: [], permissions: {
      writesOutsideWorkspace: false, credentials: [], network: [], externalWrites: false, declared: true,
    },
    compatibility: { dsh: '>=0.2.1-rc.2 <0.3.0' }, knownIssues: [], changes: '', issues: [], testEvidence: [],
    tokenCost: 0, publishedBy: 'person_a', upgradeAdvice: '',
    ...fields,
  }
}

/** The public and draft offers a fresh stub starts with. 新桩起始的公开与草稿商品。 */
function offersOf(): StubOffer[] {
  return [
    {
      name: '@veren/game-tools', title: 'Game tools', summary: 'Shell and file tools for shipping small deliverables.',
      authorPerson: 'person_a', authorCredit: 120, priceVc: 20, trialTokens: 2000, trialMinutes: 15,
      upgradeNotes: 'Patch upgrades are free; a new major needs a new order.', currentVersion: '1.2.0', versionCount: 2,
      status: 'public',
    },
    {
      name: '@veren/note-helper', title: 'Note helper', summary: 'Turns sources into cited notes.',
      authorPerson: 'person_b', authorCredit: 80, priceVc: 8, trialTokens: 1000, trialMinutes: 10,
      upgradeNotes: 'Preview only; expect breaking changes.', currentVersion: '0.9.0', versionCount: 1, status: 'public',
    },
    {
      name: '@veren/ship-kit', title: 'Ship kit', summary: 'A draft kit that is not for sale yet.',
      authorPerson: 'person_a', authorCredit: 120, priceVc: 30, trialTokens: 1500, trialMinutes: 12,
      upgradeNotes: '', currentVersion: '0.1.0', versionCount: 1, status: 'draft',
    },
    {
      name: '@veren/legacy-bridge', title: 'Legacy bridge', summary: 'A delisted offer kept for its existing licenses.',
      authorPerson: 'person_a', authorCredit: 120, priceVc: 12, trialTokens: 800, trialMinutes: 8,
      upgradeNotes: 'No further upgrades; the license stays usable.', currentVersion: '1.0.0', versionCount: 1, status: 'delisted',
    },
  ]
}

/** The published versions keyed by offer. 按商品索引的已发布版本。 */
function versionsOf(): Record<string, VersionView[]> {
  return {
    '@veren/game-tools': [
      versionOf('1.2.0', {
        tools: [{ name: 'demo_assemble' }], knownIssues: ['Long logs are truncated at 64 KiB'],
        changes: 'Adds the assembly skill.', issues: ['Review missed newly added files'],
        testEvidence: ['2 runtime cases pass'], tokenCost: 12000, upgradeAdvice: 'Upgrade for large diffs.',
      }),
      versionOf('1.1.0', { changes: 'First stable version.', tokenCost: 11000 }),
    ],
    '@veren/note-helper': [versionOf('0.9.0', { tools: [{ name: 'note_assemble' }], changes: 'Public preview.', publishedBy: 'person_b' })],
    '@veren/ship-kit': [versionOf('0.1.0', { changes: 'Draft.' })],
    '@veren/legacy-bridge': [versionOf('1.0.0', { changes: 'Last maintained version.', publishedBy: 'person_a' })],
  }
}

/** The feedback a fresh stub starts with. 新桩起始的反馈。 */
function feedbackOf(): FeedbackView[] {
  return [
    {
      id: 'feedback-1', offerName: '@veren/game-tools', version: '1.2.0', reporter: 'person_b', authorPerson: 'person_a',
      runId: 'run-feedback-1', kind: 'bug', title: 'Crashes on an empty workspace',
      body: 'Running with no files exits with a stack trace.', status: 'open', resolution: '', visibility: 'public',
      sharedAt: 1, createTime: 2,
    },
    {
      id: 'feedback-2', offerName: '@veren/game-tools', version: '1.2.0', reporter: 'person_b', authorPerson: 'person_a',
      runId: 'run-feedback-2', kind: 'bug', title: 'Slow on huge repositories',
      body: 'A 20k-file repository takes six minutes.', status: 'open', resolution: '', visibility: 'private',
      sharedAt: 0, createTime: 3,
    },
    {
      id: 'feedback-3', offerName: '@veren/game-tools', version: '1.1.0', reporter: 'person_b', authorPerson: 'person_a',
      runId: 'run-feedback-3', kind: 'bug', title: 'Upgrade lost my notes',
      body: 'After upgrading, the notes file was gone.', status: 'open', resolution: '', visibility: 'private',
      sharedAt: 0, createTime: 4,
    },
  ]
}

/** The test cases a fresh stub starts with; pass/fail is written by the runner only. 新桩起始的测试案例；pass/fail 只由运行器写入。 */
function testsOf(): TestCaseView[] {
  return [
    {
      id: 'testcase-1', offerName: '@veren/game-tools', version: '1.2.0', feedbackId: 'feedback-1', authorPerson: 'person_a',
      steps: '1. run in an empty workspace', expected: 'Writes summary.md', actual: '{"actual":"Writes summary.md"}',
      status: 'pass', runId: 'run-test-1', goalId: 'goal-test-1', createTime: 4,
    },
    {
      id: 'testcase-2', offerName: '@veren/game-tools', version: '1.2.0', feedbackId: 'feedback-2', authorPerson: 'person_a',
      steps: '1. run in a 20k-file workspace', expected: 'Finishes under a minute', actual: '', status: 'draft', runId: '', goalId: '',
      createTime: 5,
    },
  ]
}

/** Build the fresh state one stub starts from. 构造一个桩起始的全新状态。 */
export function createStubState(personId: string): StubState {
  let counter = 0
  const licenses: LicenseGrant[] = [
    {
      licenseId: 'license-1', personId: 'person_a', offerName: '@veren/game-tools', version: '1.1.0', orderId: 'order-1',
      scope: { tools: [{ name: 'demo_assemble' }], skills: [], tokenCost: 11000 }, createTime: 6,
    },
    {
      licenseId: 'license-2', personId: 'person_a', offerName: '@veren/legacy-bridge', version: '1.0.0', orderId: 'order-2',
      scope: { tools: [{ name: 'legacy_read' }], skills: [], tokenCost: 9000 }, createTime: 7,
    },
  ]
  const orders: OrderView[] = [
    { id: 'order-1', buyer: 'person_a', offerName: '@veren/game-tools', version: '1.1.0', priceVc: 20, authorPerson: 'person_a', status: 'paid', createTime: 6 },
    { id: 'order-2', buyer: 'person_a', offerName: '@veren/legacy-bridge', version: '1.0.0', priceVc: 12, authorPerson: 'person_a', status: 'paid', createTime: 7 },
  ]
  const trials: TrialView[] = [{
    id: 'trial-1', personId: 'person_a', offerName: '@veren/game-tools', version: '1.2.0', runId: 'run-trial-1', goalId: 'goal-trial-1',
    workspace: 'trials/person_a/trial-1', status: 'passed', tokens: 1800, durationMs: 42000,
  }]
  const claims: ClaimView[] = [
    { packageName: '@veren/game-tools', personId: 'person_a', status: 'verified', evidence: 'Manifest points at Ada.', verifiedBy: 'operator', verifiedAt: 8 },
    { packageName: '@veren/note-helper', personId: 'person_b', status: 'verified', evidence: 'Manifest points at Grace.', verifiedBy: 'operator', verifiedAt: 8 },
    { packageName: '@veren/ship-kit', personId: 'person_a', status: 'pending', evidence: 'Draft kit awaiting verification.', verifiedBy: '', verifiedAt: 0 },
  ]
  return {
    personId, offers: offersOf(), versions: versionsOf(), feedback: feedbackOf(), tests: testsOf(),
    licenses, orders, trials, claims,
    nextId: prefix => { counter += 1; return `${prefix}-${String(counter)}` },
  }
}

/** One public detail assembled from state; draft offers are not publicly listable. 由状态组装的公开详情；草稿商品不可公开列出。 */
export function detailOf(state: StubState, offerName: string): PluginDetail | undefined {
  const offer = state.offers.find(candidate => candidate.name === offerName && candidate.status === 'public')
  if (offer === undefined) return undefined
  const versions = state.versions[offerName] ?? []
  const current = versions.find(version => version.version === offer.currentVersion)
  return {
    ...OfferCardOf(offer), knownIssues: current?.knownIssues ?? [], versions,
    feedbackCount: state.feedback.filter(row => row.offerName === offerName && row.visibility === 'public').length,
    passingTests: state.tests.filter(row => row.offerName === offerName && row.status === 'pass').length,
  }
}

/** Project one internal offer onto the public card shape. 把内部商品投影为公开卡片形态。 */
export function OfferCardOf(offer: StubOffer): PluginCard {
  return {
    name: offer.name, title: offer.title, summary: offer.summary, authorPerson: offer.authorPerson,
    authorCredit: offer.authorCredit, priceVc: offer.priceVc, trialTokens: offer.trialTokens,
    trialMinutes: offer.trialMinutes, upgradeNotes: offer.upgradeNotes, currentVersion: offer.currentVersion,
    versionCount: offer.versionCount,
  }
}

/** The author workbench of one person. 一位作者的工作台。 */
export function workbenchOf(state: StubState, personId: string): AuthorWorkbench {
  const mine = state.offers.filter(offer => offer.authorPerson === personId)
  const names = new Set(mine.map(offer => offer.name))
  const orders = state.orders.filter(order => order.authorPerson === personId)
  return {
    personId,
    offers: mine.map(offer => ({
      name: offer.name, title: offer.title, status: offer.status, currentVersion: offer.currentVersion,
      priceVc: offer.priceVc,
      salesCount: orders.filter(order => order.offerName === offer.name).length,
      revenueVc: orders.filter(order => order.offerName === offer.name).reduce((total, order) => total + order.priceVc, 0),
    })),
    versions: mine.flatMap(offer => state.versions[offer.name] ?? []),
    orders: orders.map(order => ({ id: order.id, buyer: order.buyer, offerName: order.offerName, version: order.version, priceVc: order.priceVc })),
    revenueVc: orders.reduce((total, order) => total + order.priceVc, 0),
    trials: state.trials.filter(trial => names.has(trial.offerName)),
    openFeedback: state.feedback.filter(row => row.authorPerson === personId && (row.status === 'open' || row.status === 'acked')),
    testCases: state.tests.filter(row => row.authorPerson === personId || names.has(row.offerName)),
    pendingOwner: state.claims.filter(claim => claim.personId === personId && claim.status === 'pending').map(claim => claim.packageName),
  }
}
