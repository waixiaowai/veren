/**
 * A2 behaviour: trials and test-case runs go through the frozen runner port (503 without it,
 * never an invented run id) in isolated workspaces; feedback is private by default and only
 * published on explicit authorisation; the same person and run cannot report twice; only the
 * verified author may ack/resolve/close and resolve needs a passing case; case status comes only
 * from the runner callback; licenses exclude suspended offers but keep delisted ones; and the
 * workbench exposes only the caller's own rows.
 *
 * A2 行为：试用与测试案例运行都走冻结运行器端口（未接即 503，绝不编造 run id）并使用隔离工作区；反馈默认私有、
 * 只有显式授权才公开；同一人同一 run 不能重复报告；只有已认证作者能确认/解决/关闭，且解决需要通过的案例；案例
 * 状态只来自运行器回调；授权排除已隔离商品、保留已下架商品；工作台只暴露调用者自己的行。
 *
 * @module @veren/game-character/tests/plugin-feedback
 */

import { describe, expect, it } from 'vitest'
import { PluginOfferSchema } from '../src/entities.ts'
import { operatorOf } from '../src/route-support.ts'
import { repairLegacySchema } from '../src/schema-migration.ts'
import { StaticPluginFacts } from '../src/plugin-facts.ts'
import { PluginEconomyBook } from '../src/plugin-economy.ts'
import { trialLimitsOf, type TrialRunnerInput, type TrialRunnerPort } from '../src/plugin-trials.ts'
import { bootPlugin, pluginEntry, publishPlugin, validAssertions, versionInputOf, type PluginFixture } from './plugin-fixture.ts'
import { fakeSnapshot } from './fake-snapshot.ts'

const PACKAGE = '@acme/pdf-pack'
const RUN = 'run-real-1'

/** A runner that records what it was asked and returns a real run/goal pair per call. 记录被请求内容并按调用返回真实 run/goal 对的运行器。 */
function fakeRunner(): TrialRunnerPort & { readonly calls: TrialRunnerInput[] } {
  const calls: TrialRunnerInput[] = []
  return {
    calls,
    startTrial: async input => {
      calls.push(input)
      return { runId: `${input.kind}-run-${String(calls.length)}`, goalId: `${input.kind}-goal-${String(calls.length)}` }
    },
  }
}

/** Boot one fixture with the package published and a runner-aware book. 启动一个包已发布、带运行器簿的夹具。 */
async function sold(): Promise<{ fixture: PluginFixture; book: PluginEconomyBook; runner: ReturnType<typeof fakeRunner> }> {
  const fixture = await bootPlugin([pluginEntry(PACKAGE)])
  try {
    await fixture.createCharacter('alice')
    await fixture.createCharacter('bob')
    await fixture.createCharacter('carol')
    await publishPlugin(fixture, PACKAGE, 'alice', { price: 20 })
    const runner = fakeRunner()
    const book = new PluginEconomyBook(fixture.writer, {
      facts: new StaticPluginFacts([pluginEntry(PACKAGE)]), trialRunner: runner, runFacts: fixture.runFacts,
    })
    return { fixture, book, runner }
  } catch (error) {
    await fixture.dispose()
    throw error
  }
}

/** Report one bug from one person against one run they own, attaching the run facts first. 由某人针对其拥有的运行报告缺陷，先挂上运行事实。 */
async function bug(fixture: PluginFixture, book: PluginEconomyBook, reporter: string, requestId: string, options: { readonly public?: boolean; readonly runId?: string; readonly version?: string } = {}) {
  const runId = options.runId ?? RUN
  fixture.runFacts.attach(runId, reporter, PACKAGE, options.version ?? '1.0.0')
  return await book.reportFeedback(reporter, {
    offerName: PACKAGE, version: options.version ?? '1.0.0', runId, kind: 'bug', title: 'crashes on wide tables',
    body: 'the table overflows', ...options.public === undefined ? {} : { public: options.public },
  }, requestId)
}

/** Create a repro case as the author and start its real run through the port. 以作者身份创建复现案例并经端口启动真实运行。 */
async function runPassingCase(book: PluginEconomyBook, feedbackId: string): Promise<string> {
  const testCase = await book.createTestCase('alice', {
    offerName: PACKAGE, version: '1.0.0', feedbackId, steps: 'open a wide table', expected: 'no crash',
    assertions: validAssertions(),
  }, 'tc-1')
  const started = await book.startTestCaseRun('alice', testCase.id, 'tc-start-1')
  await book.reportTestCaseOutcome({ testCaseId: testCase.id, runId: started.runId, status: 'completed', evidence: ['no crash'], actual: 'ok' })
  return testCase.id
}

describe('trials', () => {
  it('refuses a trial with 503 when no real runner is wired', async () => {
    const fixture = await bootPlugin([pluginEntry(PACKAGE)])
    try {
      await fixture.createCharacter('bob')
      await publishPlugin(fixture, PACKAGE, 'alice')
      await expect(fixture.book.startTrial('bob', PACKAGE, 'trial-none'))
        .rejects.toMatchObject({ code: 'GAME_TRIAL_UNAVAILABLE', status: 503 })
    } finally {
      await fixture.dispose()
    }
  })

  it('books a bound trial through the injected runner and grants no license or order', async () => {
    const { fixture, book, runner } = await sold()
    try {
      const started = await book.startTrial('bob', PACKAGE, 'trial-1')
      expect(started.trial.status).toBe('running')
      expect(started.trial.runId).toBe('trial-run-1')
      expect(started.trial.goalId).toBe('trial-goal-1')
      expect(runner.calls).toHaveLength(1)
      expect(runner.calls[0]?.kind).toBe('trial')
      expect(runner.calls[0]?.trialId).toBe(started.trial.id)
      expect(runner.calls[0]?.workspace).toBe(`trials/bob/${started.trial.id}`)
      expect(runner.calls[0]?.versionSpec.version).toBe('1.0.0')
      expect(runner.calls[0]?.policy.priceVc).toBe(20)
      expect(await fixture.book.licensesOf('bob')).toHaveLength(0)
      expect(await fixture.book.ordersOf('bob')).toHaveLength(0)
    } finally {
      await fixture.dispose()
    }
  })

  it('gives two trials different isolated workspaces so they cannot see each other', async () => {
    const { fixture, book, runner } = await sold()
    try {
      const first = await book.startTrial('bob', PACKAGE, 'trial-a')
      const second = await book.startTrial('bob', PACKAGE, 'trial-b')
      expect(first.trial.workspace).not.toBe(second.trial.workspace)
      expect(first.trial.workspace).toBe(`trials/bob/${first.trial.id}`)
      expect(second.trial.workspace).toBe(`trials/bob/${second.trial.id}`)
      expect(runner.calls.map(call => call.workspace)).toEqual([first.trial.workspace, second.trial.workspace])
    } finally {
      await fixture.dispose()
    }
  })

  it('derives trial limits from the offer policy and strips dangerous tools', () => {
    const limits = trialLimitsOf({
      trialTokens: 5_000, trialMinutes: 10, personId: 'bob', trialId: 'trial-1',
      declaredTools: ['render_pdf', 'publish_tool', 'web_fetch', 'secret_reader'],
    })
    expect(limits.tokens).toBe(5_000)
    expect(limits.minutes).toBe(10)
    expect(limits.workspace).toBe('trials/bob/trial-1')
    expect(limits.tools).toContain('render_pdf')
    expect(limits.tools).not.toContain('publish_tool')
    expect(limits.tools).not.toContain('web_fetch')
    expect(limits.tools).not.toContain('secret_reader')
  })

  it('applies one terminal trial outcome and ignores a repeated callback', async () => {
    const { fixture, book } = await sold()
    try {
      const started = await book.startTrial('bob', PACKAGE, 'trial-2')
      const outcome = {
        trialId: started.trial.id, runId: started.trial.runId, status: 'completed' as const,
        tokens: 900, durationMs: 30_000, evidence: ['step 1 ok'],
      }
      await book.reportTrialOutcome(outcome)
      await book.reportTrialOutcome({ ...outcome, tokens: 9_999, status: 'failed' })
      const trials = await book.trialsOf('bob')
      expect(trials[0]?.status).toBe('passed')
      expect(trials[0]?.tokens).toBe(900)
    } finally {
      await fixture.dispose()
    }
  })
})

describe('versioned trials', () => {
  it('runs an owned old version while the storefront moved to a newer one', async () => {
    const { fixture, book, runner } = await sold()
    try {
      await fixture.fund('bob', 100)
      await fixture.book.purchase('bob', PACKAGE, '1.0.0', 'order-old')
      await fixture.book.publishVersion('alice', PACKAGE, 'v-1-1', versionInputOf(PACKAGE, '1.1.0'))
      const started = await book.startTrial('bob', PACKAGE, 'trial-old', '1.0.0')
      expect(started.trial.version).toBe('1.0.0')
      expect(runner.calls.at(-1)?.version).toBe('1.0.0')
      expect(started.limits.workspace).toBe(`trials/bob/${started.trial.id}`)
      expect(await book.licensesOf('bob')).toHaveLength(1)
    } finally {
      await fixture.dispose()
    }
  })

  it('refuses a version the buyer neither owns nor finds on sale', async () => {
    const { fixture, book } = await sold()
    try {
      await fixture.book.publishVersion('alice', PACKAGE, 'v-1-1', versionInputOf(PACKAGE, '1.1.0'))
      await expect(book.startTrial('bob', PACKAGE, 'trial-unowned', '1.0.0')).rejects.toMatchObject({
        code: 'GAME_RULE_REFUSED',
        details: { requestedVersion: '1.0.0', currentVersion: '1.1.0', owned: [] },
      })
    } finally {
      await fixture.dispose()
    }
  })

  it('defaults to the current storefront version', async () => {
    const { fixture, book, runner } = await sold()
    try {
      await fixture.book.publishVersion('alice', PACKAGE, 'v-1-1', versionInputOf(PACKAGE, '1.1.0'))
      const started = await book.startTrial('bob', PACKAGE, 'trial-current')
      expect(started.trial.version).toBe('1.1.0')
      expect(runner.calls.at(-1)?.version).toBe('1.1.0')
    } finally {
      await fixture.dispose()
    }
  })

  it('replays the same request id without starting a second run', async () => {
    const { fixture, book, runner } = await sold()
    try {
      const first = await book.startTrial('bob', PACKAGE, 'trial-replay')
      const replay = await book.startTrial('bob', PACKAGE, 'trial-replay')
      expect(replay.trial.id).toBe(first.trial.id)
      expect(runner.calls.filter(call => call.kind === 'trial')).toHaveLength(1)
    } finally {
      await fixture.dispose()
    }
  })


  it('starts two concurrent trials for one person without nesting a transaction', async () => {
    const { fixture, book, runner } = await sold()
    try {
      await fixture.fund('bob', 100)
      await fixture.book.purchase('bob', PACKAGE, '1.0.0', 'order-old')
      await fixture.book.publishVersion('alice', PACKAGE, 'v-1-1', versionInputOf(PACKAGE, '1.1.0'))
      const [oldTrial, currentTrial] = await Promise.all([
        book.startTrial('bob', PACKAGE, 'trial-concurrent-old', '1.0.0'),
        book.startTrial('bob', PACKAGE, 'trial-concurrent-current'),
      ])
      expect(oldTrial.trial.version).toBe('1.0.0')
      expect(currentTrial.trial.version).toBe('1.1.0')
      const rows = await book.trialsOf('bob')
      expect(rows).toHaveLength(2)
      expect(rows.map(row => row.version).sort()).toEqual(['1.0.0', '1.1.0'])
      expect(runner.calls.filter(call => call.kind === 'trial')).toHaveLength(2)
    } finally {
      await fixture.dispose()
    }
  })

  it('books one trial only when the same request id is replayed concurrently', async () => {
    const { fixture, book, runner } = await sold()
    try {
      const calls = await Promise.all([
        book.startTrial('bob', PACKAGE, 'trial-same-request'),
        book.startTrial('bob', PACKAGE, 'trial-same-request'),
      ])
      expect(calls[0]?.trial.id).toBe(calls[1]?.trial.id)
      expect(await book.trialsOf('bob')).toHaveLength(1)
      expect(runner.calls.filter(call => call.kind === 'trial')).toHaveLength(1)
    } finally {
      await fixture.dispose()
    }
  })

  it('writes no trial row when the snapshot is missing before booking', async () => {
    const { fixture, book } = await sold()
    try {
      await fixture.fund('bob', 100)
      await fixture.book.purchase('bob', PACKAGE, '1.0.0', 'order-old')
      await fixture.book.publishVersion('alice', PACKAGE, 'v-1-1', versionInputOf(PACKAGE, '1.1.0'))
      const hiddenPort = {
        ensureSnapshot: async () => { throw new Error('no snapshot') },
        snapshotOf: async (_offer: string, snapshotVersion: string) => snapshotVersion === '1.0.0'
          ? undefined : fakeSnapshot(PACKAGE, snapshotVersion),
        snapshotsOf: async () => [],
      }
      const hiddenBook = new PluginEconomyBook(fixture.writer, {
        facts: new StaticPluginFacts([pluginEntry(PACKAGE)]), trialRunner: fakeRunner(),
        runFacts: fixture.runFacts, snapshots: hiddenPort,
      })
      await expect(hiddenBook.startTrial('bob', PACKAGE, 'trial-no-snapshot-row', '1.0.0'))
        .rejects.toMatchObject({ code: 'GAME_RULE_REFUSED', details: { reason: 'no-snapshot' } })
      expect(await book.trialsOf('bob')).toHaveLength(0)
    } finally {
      await fixture.dispose()
    }
  })

  it('refuses an owned version whose snapshot is missing', async () => {
    const { fixture, book } = await sold()
    try {
      await fixture.fund('bob', 100)
      await fixture.book.purchase('bob', PACKAGE, '1.0.0', 'order-old')
      await fixture.book.publishVersion('alice', PACKAGE, 'v-1-1', versionInputOf(PACKAGE, '1.1.0'))
      const hiddenPort = {
        ensureSnapshot: async () => { throw new Error('no snapshot') },
        snapshotOf: async (_offer: string, snapshotVersion: string) => snapshotVersion === '1.0.0'
          ? undefined : fakeSnapshot(PACKAGE, snapshotVersion),
        snapshotsOf: async () => [],
      }
      const hiddenBook = new PluginEconomyBook(fixture.writer, {
        facts: new StaticPluginFacts([pluginEntry(PACKAGE)]), trialRunner: fakeRunner(),
        runFacts: fixture.runFacts, snapshots: hiddenPort,
      })
      await expect(hiddenBook.startTrial('bob', PACKAGE, 'trial-no-snapshot', '1.0.0')).rejects.toMatchObject({
        code: 'GAME_RULE_REFUSED', details: { reason: 'no-snapshot' },
      })
    } finally {
      await fixture.dispose()
    }
  })
})

describe('feedback', () => {
  it('refuses a report without a real run', async () => {
    const { fixture, book } = await sold()
    try {
      await expect(book.reportFeedback('bob', {
        offerName: PACKAGE, version: '1.0.0', runId: '', kind: 'bug', title: 'x', body: 'y',
      }, 'fb-no-run')).rejects.toMatchObject({ code: 'GAME_INVALID_INPUT' })
    } finally {
      await fixture.dispose()
    }
  })

  it('keeps feedback private by default and absent from the public detail count', async () => {
    const { fixture, book } = await sold()
    try {
      const report = await bug(fixture, book, 'bob', 'fb-1')
      expect(report.visibility).toBe('private')
      expect(report.sharedAt).toBe(0)
      expect((await book.offerDetail(PACKAGE)).feedbackCount).toBe(0)
    } finally {
      await fixture.dispose()
    }
  })

  it('publishes feedback only with an explicit public authorisation and records the time', async () => {
    const { fixture, book } = await sold()
    try {
      const report = await bug(fixture, book, 'bob', 'fb-1', { public: true })
      expect(report.visibility).toBe('public')
      expect(report.sharedAt).toBeGreaterThan(0)
      expect((await book.offerDetail(PACKAGE)).feedbackCount).toBe(1)
    } finally {
      await fixture.dispose()
    }
  })

  it('returns the first report when the same person reports the same real run twice', async () => {
    const { fixture, book } = await sold()
    try {
      const first = await bug(fixture, book, 'bob', 'fb-1')
      const second = await bug(fixture, book, 'bob', 'fb-2')
      expect(second.id).toBe(first.id)
      expect(await book.workbenchOf('alice').then(workbench => workbench.openFeedback)).toHaveLength(1)
    } finally {
      await fixture.dispose()
    }
  })

  it('refuses a second person reporting the very same run they do not own', async () => {
    const { fixture, book } = await sold()
    try {
      const fromBob = await bug(fixture, book, 'bob', 'fb-bob')
      fixture.runFacts.attach(RUN, 'bob', PACKAGE, '1.0.0')
      await expect(book.reportFeedback('carol', {
        offerName: PACKAGE, version: '1.0.0', runId: RUN, kind: 'bug', title: 'x', body: 'y',
      }, 'fb-carol')).rejects.toMatchObject({ code: 'GAME_NOT_OWNER' })
      expect(await book.workbenchOf('alice').then(workbench => workbench.openFeedback)).toHaveLength(1)
      expect(fromBob.reporter).toBe('bob')
    } finally {
      await fixture.dispose()
    }
  })

  it('refuses acknowledge, resolve and close to a buyer and to an anonymous model', async () => {
    const { fixture, book } = await sold()
    try {
      const report = await bug(fixture, book, 'bob', 'fb-1')
      await expect(book.actOnFeedback('bob', report.id, 'ack', 'ack-bob')).rejects.toMatchObject({ code: 'GAME_NOT_OWNER' })
      await expect(book.actOnFeedback('bob', report.id, 'resolve', 'resolve-bob')).rejects.toMatchObject({ code: 'GAME_NOT_OWNER' })
      await expect(book.actOnFeedback('model:anonymous', report.id, 'close', 'close-model')).rejects.toMatchObject({ code: 'GAME_NOT_OWNER' })
    } finally {
      await fixture.dispose()
    }
  })

  it('refuses to resolve without a passing test case for the offer version', async () => {
    const { fixture, book } = await sold()
    try {
      const report = await bug(fixture, book, 'bob', 'fb-1')
      await book.actOnFeedback('alice', report.id, 'ack', 'ack-1')
      await expect(book.actOnFeedback('alice', report.id, 'resolve', 'resolve-1'))
        .rejects.toMatchObject({ code: 'GAME_CONFLICT' })
      expect((await book.workbenchOf('alice')).openFeedback.map(view => view.status)).toEqual(['acked'])
    } finally {
      await fixture.dispose()
    }
  })

  it('resolves after a passing case exists and then closes the report', async () => {
    const { fixture, book } = await sold()
    try {
      const report = await bug(fixture, book, 'bob', 'fb-1')
      await runPassingCase(book, report.id)
      const resolved = await book.actOnFeedback('alice', report.id, 'resolve', 'resolve-1', 'fixed in 1.0.1')
      expect(resolved.status).toBe('resolved')
      expect((await book.actOnFeedback('alice', report.id, 'close', 'close-1')).status).toBe('closed')
    } finally {
      await fixture.dispose()
    }
  })

  it('lets the reporter write a repro case but not a stranger', async () => {
    const { fixture, book } = await sold()
    try {
      const report = await bug(fixture, book, 'bob', 'fb-1')
      const mine = await book.createTestCase('bob', {
        offerName: PACKAGE, version: '1.0.0', feedbackId: report.id, steps: 'wide table', expected: 'no crash',
        assertions: validAssertions(),
      }, 'tc-bob')
      expect(mine.authorPerson).toBe('bob')
      await expect(book.createTestCase('carol', {
        offerName: PACKAGE, version: '1.0.0', feedbackId: report.id, steps: 'wide table', expected: 'no crash',
        assertions: validAssertions(),
      }, 'tc-carol')).rejects.toMatchObject({ code: 'GAME_NOT_OWNER' })
    } finally {
      await fixture.dispose()
    }
  })
})

describe('feedback run ownership and visibility', () => {
  it('fails loud with 503 when no kernel facts port is wired', async () => {
    const fixture = await bootPlugin([pluginEntry(PACKAGE)])
    try {
      await fixture.createCharacter('bob')
      await publishPlugin(fixture, PACKAGE, 'alice')
      await expect(new PluginEconomyBook(fixture.writer, {}).reportFeedback('bob', {
        offerName: PACKAGE, version: '1.0.0', runId: RUN, kind: 'bug', title: 'x', body: 'y',
      }, 'fb-no-facts')).rejects.toMatchObject({ code: 'GAME_TRIAL_UNAVAILABLE', status: 503 })
    } finally {
      await fixture.dispose()
    }
  })

  it('refuses a report whose run does not exist', async () => {
    const { fixture, book } = await sold()
    try {
      await expect(book.reportFeedback('bob', {
        offerName: PACKAGE, version: '1.0.0', runId: 'run-missing', kind: 'bug', title: 'x', body: 'y',
      }, 'fb-missing')).rejects.toMatchObject({ code: 'GAME_NOT_FOUND', details: { runId: 'run-missing' } })
    } finally {
      await fixture.dispose()
    }
  })

  it('refuses a report against a run whose goal another person created', async () => {
    const { fixture, book } = await sold()
    try {
      fixture.runFacts.attach(RUN, 'bob', PACKAGE, '1.0.0')
      await expect(book.reportFeedback('carol', {
        offerName: PACKAGE, version: '1.0.0', runId: RUN, kind: 'bug', title: 'x', body: 'y',
      }, 'fb-carol')).rejects.toMatchObject({
        code: 'GAME_NOT_OWNER', details: { runId: RUN, expected: 'carol', actual: 'bob' },
      })
    } finally {
      await fixture.dispose()
    }
  })

  it('refuses a report whose version differs from the run plugin fact', async () => {
    const { fixture, book } = await sold()
    try {
      fixture.runFacts.attach(RUN, 'bob', PACKAGE, '1.0.0')
      await expect(book.reportFeedback('bob', {
        offerName: PACKAGE, version: '0.9.0', runId: RUN, kind: 'bug', title: 'x', body: 'y',
      }, 'fb-version')).rejects.toMatchObject({ code: 'GAME_INVALID_INPUT', details: { runId: RUN } })
    } finally {
      await fixture.dispose()
    }
  })

  it('proves ownership through run.pluginScope and refuses a forged scope fact', async () => {
    const { fixture, book } = await sold()
    try {
      fixture.runFacts.attach('run-scope-ok', 'bob', PACKAGE, '1.0.0', 'pluginScope')
      const accepted = await book.reportFeedback('bob', {
        offerName: PACKAGE, version: '1.0.0', runId: 'run-scope-ok', kind: 'bug', title: 'scope ok', body: 'y',
      }, 'fb-scope-ok')
      expect(accepted.reporter).toBe('bob')
      fixture.runFacts.attach('run-scope-bad', 'bob', PACKAGE, '1.0.0', 'pluginScope')
      fixture.runFacts.setFact('run-scope-bad', 'run.pluginScope', {
        runId: 'run-scope-bad', personId: 'bob', installed: [{ packageName: PACKAGE, version: '0.9.0' }],
      })
      await expect(book.reportFeedback('bob', {
        offerName: PACKAGE, version: '1.0.0', runId: 'run-scope-bad', kind: 'bug', title: 'forged', body: 'y',
      }, 'fb-scope-bad')).rejects.toMatchObject({ code: 'GAME_INVALID_INPUT', details: { runId: 'run-scope-bad' } })
    } finally {
      await fixture.dispose()
    }
  })

  it('lets only the reporter, the verified author and the operator read a private report', async () => {
    const { fixture, book } = await sold()
    try {
      const report = await bug(fixture, book, 'bob', 'fb-1')
      expect((await book.feedbackFor({ personId: 'bob', canActForAny: false }, report.id)).id).toBe(report.id)
      expect((await book.feedbackFor({ personId: 'alice', canActForAny: false }, report.id)).id).toBe(report.id)
      expect((await book.feedbackFor({ personId: 'operator', canActForAny: true }, report.id)).id).toBe(report.id)
      await expect(book.feedbackFor({ personId: 'carol', canActForAny: false }, report.id))
        .rejects.toMatchObject({ code: 'GAME_NOT_OWNER' })
      await expect(book.feedbackFor({ personId: 'bob', canActForAny: false }, 'feedback-missing'))
        .rejects.toMatchObject({ code: 'GAME_NOT_FOUND' })
    } finally {
      await fixture.dispose()
    }
  })

  it('shares a report only as its reporter, idempotently, and the public view hides the run identity', async () => {
    const { fixture, book } = await sold()
    try {
      const report = await bug(fixture, book, 'bob', 'fb-1')
      expect(await book.publicFeedback(PACKAGE)).toHaveLength(0)
      await expect(book.shareFeedback('carol', report.id, 'share-carol')).rejects.toMatchObject({ code: 'GAME_NOT_OWNER' })
      const shared = await book.shareFeedback('bob', report.id, 'share-1')
      expect(shared.visibility).toBe('public')
      expect(shared.sharedAt).toBeGreaterThan(0)
      const again = await book.shareFeedback('bob', report.id, 'share-2')
      expect(again.sharedAt).toBe(shared.sharedAt)
      const publicRows = await book.publicFeedback(PACKAGE)
      expect(publicRows).toHaveLength(1)
      expect(publicRows[0]).not.toHaveProperty('runId')
      expect(publicRows[0]).not.toHaveProperty('trialId')
      expect(publicRows[0]?.title).toBe('crashes on wide tables')
    } finally {
      await fixture.dispose()
    }
  })
})

describe('test-case runs', () => {
  it('refuses a case run with 503 when no runner is wired', async () => {
    const fixture = await bootPlugin([pluginEntry(PACKAGE)])
    try {
      await fixture.createCharacter('alice')
      await fixture.createCharacter('bob')
      await publishPlugin(fixture, PACKAGE, 'alice')
      fixture.runFacts.attach(RUN, 'bob', PACKAGE, '1.0.0')
      const report = await fixture.book.reportFeedback('bob', {
        offerName: PACKAGE, version: '1.0.0', runId: RUN, kind: 'bug', title: 'x', body: 'y',
      }, 'fb-1')
      const testCase = await fixture.book.createTestCase('alice', {
        offerName: PACKAGE, version: '1.0.0', feedbackId: report.id, steps: 's', expected: 'e',
        assertions: validAssertions(),
      }, 'tc-1')
      await expect(fixture.book.startTestCaseRun('alice', testCase.id, 'tc-run'))
        .rejects.toMatchObject({ code: 'GAME_TRIAL_UNAVAILABLE', status: 503 })
    } finally {
      await fixture.dispose()
    }
  })

  it('starts a case run only as the author, binds the runner ids and replays the same run', async () => {
    const { fixture, book, runner } = await sold()
    try {
      const report = await bug(fixture, book, 'bob', 'fb-1')
      const testCase = await book.createTestCase('alice', {
        offerName: PACKAGE, version: '1.0.0', feedbackId: report.id, steps: 'wide table', expected: 'no crash',
        assertions: validAssertions(),
      }, 'tc-1')
      await expect(book.startTestCaseRun('bob', testCase.id, 'tc-bob')).rejects.toMatchObject({ code: 'GAME_NOT_OWNER' })
      const started = await book.startTestCaseRun('alice', testCase.id, 'tc-start')
      expect(started.status).toBe('running')
      expect(started.runId).toBe('testcase-run-1')
      expect(started.goalId).toBe('testcase-goal-1')
      expect(runner.calls[0]?.kind).toBe('testcase')
      expect(runner.calls[0]?.testCaseId).toBe(testCase.id)
      expect(runner.calls[0]?.workspace).toBe(`testcases/alice/${testCase.id}`)
      const replay = await book.startTestCaseRun('alice', testCase.id, 'tc-start')
      expect(replay.runId).toBe(started.runId)
      expect(runner.calls).toHaveLength(1)
    } finally {
      await fixture.dispose()
    }
  })

  it('writes pass and fail only from the runner callback and ignores repeats', async () => {
    const { fixture, book } = await sold()
    try {
      const report = await bug(fixture, book, 'bob', 'fb-1')
      const testCase = await book.createTestCase('alice', {
        offerName: PACKAGE, version: '1.0.0', feedbackId: report.id, steps: 'wide table', expected: 'no crash',
        assertions: validAssertions(),
      }, 'tc-1')
      const started = await book.startTestCaseRun('alice', testCase.id, 'tc-start')
      await book.reportTestCaseOutcome({ testCaseId: testCase.id, runId: started.runId, status: 'completed', evidence: ['ok'], actual: 'ok' })
      await book.reportTestCaseOutcome({ testCaseId: testCase.id, runId: started.runId, status: 'failed', evidence: ['late'] })
      const cases = await book.testCasesOf(PACKAGE)
      expect(cases[0]?.status).toBe('pass')
      expect(cases[0]?.runId).toBe(started.runId)
    } finally {
      await fixture.dispose()
    }
  })

  it('maps the runner boolean verdict onto pass and fail, as the earlier runner sends it', async () => {
    const { fixture, book } = await sold()
    try {
      const report = await bug(fixture, book, 'bob', 'fb-1')
      const testCase = await book.createTestCase('alice', {
        offerName: PACKAGE, version: '1.0.0', feedbackId: report.id, steps: 'wide table', expected: 'no crash',
        assertions: validAssertions(),
      }, 'tc-1')
      const started = await book.startTestCaseRun('alice', testCase.id, 'tc-start-boolean')
      await book.reportTestCaseOutcome({
        testCaseId: testCase.id, runId: started.runId, passed: true, evidence: ['written this run: testcase-notes.md'],
      })
      const passed = (await book.testCasesOf(PACKAGE))[0]
      expect(passed?.status).toBe('pass')
      expect(JSON.parse(passed?.actual ?? '{}')).toMatchObject({ evidence: ['written this run: testcase-notes.md'] })

      const other = await book.createTestCase('alice', {
        offerName: PACKAGE, version: '1.0.0', steps: 'wide table v2', expected: 'no crash v2',
        assertions: validAssertions(),
      }, 'tc-2')
      const failedRun = await book.startTestCaseRun('alice', other.id, 'tc-start-failed')
      await book.reportTestCaseOutcome({ testCaseId: other.id, runId: failedRun.runId, passed: false, evidence: ['tool returned an error'] })
      expect((await book.testCasesOf(PACKAGE)).find(view => view.id === other.id)?.status).toBe('fail')
    } finally {
      await fixture.dispose()
    }
  })

  it('restarts a draft case whose previous run left no valid result', async () => {
    const { fixture, book, runner } = await sold()
    try {
      const report = await bug(fixture, book, 'bob', 'fb-1')
      const testCase = await book.createTestCase('alice', {
        offerName: PACKAGE, version: '1.0.0', feedbackId: report.id, steps: 's', expected: 'e',
        assertions: validAssertions(),
      }, 'tc-1')
      const first = await book.startTestCaseRun('alice', testCase.id, 'tc-start-1')
      await book.reportTestCaseOutcome({ testCaseId: testCase.id, runId: first.runId, status: 'stopped', evidence: ['deadline'] })
      expect((await book.testCasesOf(PACKAGE))[0]?.status).toBe('draft')
      const second = await book.startTestCaseRun('alice', testCase.id, 'tc-start-2')
      expect(second.status).toBe('running')
      expect(second.runId).not.toBe(first.runId)
      expect(runner.calls.filter(call => call.kind === 'testcase')).toHaveLength(2)
    } finally {
      await fixture.dispose()
    }
  })

  it('previews the current storefront version for both trials and test cases', async () => {
    const { fixture, book, runner } = await sold()
    try {
      await fixture.book.publishVersion('alice', PACKAGE, 'v-current', versionInputOf(PACKAGE, '1.1.0'))
      const trial = await book.startTrial('bob', PACKAGE, 'trial-current')
      expect(trial.trial.version).toBe('1.1.0')
      expect(runner.calls[0]?.version).toBe('1.1.0')
      const report = await bug(fixture, book, 'bob', 'fb-current')
      const testCase = await book.createTestCase('alice', {
        offerName: PACKAGE, version: '1.0.0', feedbackId: report.id, steps: 's', expected: 'e',
        assertions: validAssertions(),
      }, 'tc-current')
      const started = await book.startTestCaseRun('alice', testCase.id, 'tc-run-current')
      expect(started.version).toBe('1.0.0')
      expect((await book.testCasesOf(PACKAGE)).find(view => view.id === testCase.id)?.version).toBe('1.0.0')
      expect(runner.calls.filter(call => call.kind === 'testcase')[0]?.version).toBe('1.0.0')
    } finally {
      await fixture.dispose()
    }
  })

  it('refuses a run whose storefront version has no version row', async () => {
    const { fixture, book } = await sold()
    try {
      const offers = fixture.source.manager.getRepository(PluginOfferSchema)
      await offers.save({ ...(await offers.findOneBy({ name: PACKAGE })), current_version: '9.9.9' })
      await expect(book.startTrial('bob', PACKAGE, 'trial-broken')).rejects.toMatchObject({ code: 'GAME_RULE_REFUSED' })
      const testCase = await book.createTestCase('alice', {
        offerName: PACKAGE, version: '9.9.9', steps: 's', expected: 'e',
        assertions: validAssertions(),
      }, 'tc-broken')
      await expect(book.startTestCaseRun('alice', testCase.id, 'tc-run-broken')).rejects.toMatchObject({ code: 'GAME_RULE_REFUSED' })
    } finally {
      await fixture.dispose()
    }
  })

  it('keeps handling feedback after the offer is delisted', async () => {
    const { fixture, book } = await sold()
    try {
      const report = await bug(fixture, book, 'bob', 'fb-1')
      await fixture.book.delistOffer('alice', PACKAGE, 'delist-1')
      await runPassingCase(book, report.id)
      const resolved = await book.actOnFeedback('alice', report.id, 'resolve', 'resolve-1', 'fixed')
      expect(resolved.status).toBe('resolved')
    } finally {
      await fixture.dispose()
    }
  })
})

describe('case-feedback binding, fixed version and assertions', () => {
  it('refuses to resolve a feedback whose own case is missing even when another feedback passed', async () => {
    const { fixture, book } = await sold()
    try {
      const first = await bug(fixture, book, 'bob', 'fb-1')
      const second = await bug(fixture, book, 'bob', 'fb-2', { runId: 'run-real-2' })
      await runPassingCase(book, first.id)
      await expect(book.actOnFeedback('alice', second.id, 'resolve', 'resolve-2'))
        .rejects.toMatchObject({ code: 'GAME_CONFLICT', details: { feedbackId: second.id, neededVersion: '1.0.0' } })
    } finally {
      await fixture.dispose()
    }
  })

  it('closes without resolving or writing a fixed version', async () => {
    const { fixture, book } = await sold()
    try {
      const report = await bug(fixture, book, 'bob', 'fb-1')
      const closed = await book.actOnFeedback('alice', report.id, 'close', 'close-1', 'not reproducible')
      expect(closed.status).toBe('closed')
      expect(closed.fixedVersion).toBe('')
    } finally {
      await fixture.dispose()
    }
  })

  it('records the new version as fixed_version once a higher-version case for that feedback passes', async () => {
    const { fixture, book } = await sold()
    try {
      const report = await bug(fixture, book, 'bob', 'fb-1')
      await runPassingCase(book, report.id)
      await fixture.book.publishVersion('alice', PACKAGE, 'v-1-1', versionInputOf(PACKAGE, '1.1.0'))
      const higher = await book.createTestCase('alice', {
        offerName: PACKAGE, version: '1.1.0', feedbackId: report.id, steps: 'v2 repro', expected: 'no crash',
        assertions: validAssertions(),
      }, 'tc-1-1')
      const started = await book.startTestCaseRun('alice', higher.id, 'tc-start-1-1')
      await book.reportTestCaseOutcome({ testCaseId: higher.id, runId: started.runId, status: 'completed', evidence: ['fixed'] })
      const resolved = await book.actOnFeedback('alice', report.id, 'resolve', 'resolve-1', 'fixed in 1.1.0')
      expect(resolved.status).toBe('resolved')
      expect(resolved.fixedVersion).toBe('1.1.0')
    } finally {
      await fixture.dispose()
    }
  })

  it('rejects malformed assertions and stores a JSON string round-trip exactly', async () => {
    const { fixture, book } = await sold()
    try {
      const report = await bug(fixture, book, 'bob', 'fb-1')
      await expect(book.createTestCase('alice', {
        offerName: PACKAGE, version: '1.0.0', feedbackId: report.id, steps: 's', expected: 'e',
        assertions: [{ kind: 'nonsense' }],
      }, 'tc-bad')).rejects.toMatchObject({ code: 'GAME_INVALID_INPUT' })
      const assertions = [{ kind: 'tool-result', tool: 'render_pdf', args: { pages: 1 }, expect: { contains: 'pdf' } }]
      const fromString = await book.createTestCase('alice', {
        offerName: PACKAGE, version: '1.0.0', feedbackId: report.id, steps: 's', expected: 'e',
        assertions: JSON.stringify(assertions),
      }, 'tc-good')
      expect(fromString.assertions).toEqual(assertions)
      expect(fromString.manual).toBe(false)
      expect(fromString.status).toBe('draft')
    } finally {
      await fixture.dispose()
    }
  })

  it('creates a manual needs-review case when assertions are absent: it cannot run or resolve', async () => {
    const { fixture, book } = await sold()
    try {
      const report = await bug(fixture, book, 'bob', 'fb-1')
      const manualCase = await book.createTestCase('alice', {
        offerName: PACKAGE, version: '1.0.0', feedbackId: report.id, steps: 's', expected: 'e',
      }, 'tc-manual')
      expect(manualCase.status).toBe('needs-review')
      expect(manualCase.manual).toBe(true)
      expect(manualCase.assertions).toEqual([])
      await expect(book.startTestCaseRun('alice', manualCase.id, 'tc-run-manual'))
        .rejects.toMatchObject({ code: 'GAME_RULE_REFUSED' })
      await expect(book.actOnFeedback('alice', report.id, 'resolve', 'resolve-manual'))
        .rejects.toMatchObject({ code: 'GAME_CONFLICT' })
      await book.reportTestCaseOutcome({ testCaseId: manualCase.id, runId: '', status: 'needs-review', evidence: [] })
      const stored = (await book.testCasesOf(PACKAGE)).find(view => view.id === manualCase.id)
      expect(stored?.status).toBe('needs-review')
      expect(stored?.manual).toBe(true)
    } finally {
      await fixture.dispose()
    }
  })

  it('refuses a second case for the same feedback and version, and the database index backs it', async () => {
    const { fixture, book } = await sold()
    try {
      const report = await bug(fixture, book, 'bob', 'fb-1')
      const first = await book.createTestCase('alice', {
        offerName: PACKAGE, version: '1.0.0', feedbackId: report.id, steps: 's', expected: 'e',
        assertions: validAssertions(),
      }, 'tc-1')
      await expect(book.createTestCase('alice', {
        offerName: PACKAGE, version: '1.0.0', feedbackId: report.id, steps: 's2', expected: 'e2',
        assertions: validAssertions(),
      }, 'tc-2')).rejects.toMatchObject({ code: 'GAME_CONFLICT' })
      await repairLegacySchema(fixture.source)
      await expect(fixture.source.query(
        'INSERT INTO game_test_case (id, offer_name, version, feedback_id, author_person, status, assertions_json, manual) '
        + "VALUES ('tc-raw', ?, '1.0.0', ?, 'alice', 'draft', '[]', 0)", [PACKAGE, report.id],
      )).rejects.toThrow()
      expect((await book.testCasesOf(PACKAGE)).map(view => view.id)).toContain(first.id)
    } finally {
      await fixture.dispose()
    }
  })
})

describe('workbench, refresh and licenses', () => {
  it('aggregates only the offers, orders, trials and feedback the caller owns', async () => {
    const { fixture, book } = await sold()
    try {
      await fixture.fund('bob', 100)
      await fixture.book.purchase('bob', PACKAGE, '1.0.0', 'order-1')
      const started = await book.startTrial('carol', PACKAGE, 'trial-1')
      await book.reportTrialOutcome({ trialId: started.trial.id, runId: started.trial.runId, status: 'failed', tokens: 10, durationMs: 5, evidence: [] })
      await bug(fixture, book, 'bob', 'fb-1')
      const alice = await book.workbenchOf('alice')
      expect(alice.offers.map(offer => offer.name)).toEqual([PACKAGE])
      expect(alice.revenueVc).toBe(20)
      expect(alice.orders).toHaveLength(1)
      expect(alice.openFeedback).toHaveLength(1)
      expect(alice.trials).toHaveLength(0)
      const carol = await book.workbenchOf('carol')
      expect(carol.trials).toHaveLength(1)
      expect(carol.offers).toHaveLength(0)
      expect(carol.orders).toHaveLength(0)
    } finally {
      await fixture.dispose()
    }
  })

  it('refreshes idempotently: a second refresh creates no duplicate draft and keeps pending-owner', async () => {
    const fixture = await bootPlugin([pluginEntry(PACKAGE), pluginEntry('@deepseek-ai/dsh-tool-fs')])
    try {
      const first = await fixture.book.refreshDrafts()
      expect(first.draftsCreated).toBe(1)
      expect(first.skippedBase).toEqual(['@deepseek-ai/dsh-tool-fs'])
      expect(first.pendingOwner).toEqual([PACKAGE])
      const second = await fixture.book.refreshDrafts()
      expect(second.draftsCreated).toBe(0)
      expect(second.observed).toBe(1)
      expect(second.pendingOwner).toEqual([PACKAGE])
    } finally {
      await fixture.dispose()
    }
  })

  it('rejects the operator-only refresh caller and accepts the operator plane', () => {
    const request = (canActForAny: boolean) => ({
      method: 'POST' as const, params: {}, body: {}, query: new URLSearchParams(),
      principal: { personId: canActForAny ? 'operator' : 'bob', canActForAny, source: canActForAny ? 'operator' : 'browser' },
    })
    expect(() => operatorOf(request(false) as never)).toThrowError(expect.objectContaining({ code: 'GAME_FORBIDDEN', status: 403 }))
    expect(operatorOf(request(true) as never)).toBe('operator')
  })

  it('returns license grants with scope, excluding a suspended offer but keeping a delisted one', async () => {
    const { fixture, book } = await sold()
    try {
      await fixture.fund('bob', 100)
      await fixture.book.purchase('bob', PACKAGE, '1.0.0', 'order-1')
      const grants = await book.licensesOf('bob')
      expect(grants).toHaveLength(1)
      expect(grants[0]).toMatchObject({ offerName: PACKAGE, version: '1.0.0' })
      expect(grants[0]?.scope.tools.map(tool => tool.name)).toEqual(['render_pdf'])
      expect(await book.licensesOf('carol')).toEqual([])
      await fixture.book.delistOffer('alice', PACKAGE, 'delist-1')
      expect(await book.licensesOf('bob')).toHaveLength(1)
      const offers = fixture.source.manager.getRepository(PluginOfferSchema)
      const suspended = await offers.findOneBy({ name: PACKAGE })
      await offers.save({ ...suspended, status: 'suspended' })
      expect(await book.licensesOf('bob')).toEqual([])
    } finally {
      await fixture.dispose()
    }
  })

  it('survives its license seam being called detached from the book, as the runner does', async () => {
    const { fixture, book } = await sold()
    try {
      await fixture.fund('bob', 100)
      await fixture.book.purchase('bob', PACKAGE, '1.0.0', 'order-1')
      const { licensesOf } = book
      expect((await licensesOf('bob')).map(grant => grant.version)).toEqual(['1.0.0'])
      const { reportTrialOutcome } = book
      await expect(reportTrialOutcome({
        trialId: 'missing-trial', runId: 'run-x', status: 'failed', tokens: 0, durationMs: 0, evidence: [],
      })).rejects.toMatchObject({ code: 'GAME_NOT_FOUND' })
    } finally {
      await fixture.dispose()
    }
  })
})
