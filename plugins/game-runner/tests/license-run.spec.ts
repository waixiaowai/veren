/**
 * License-driven runs end to end: a dispatch installs the licensed plugin into the real
 * agent scope, persists the `run.pluginScope` fact, releases everything when the goal
 * stops, and a broken trial refuses before any work is delivered.
 *
 * license 驱动运行的端到端证据：派发把已授权插件装进真实 agent 作用域、落盘 `run.pluginScope` 事实、目标
 * 停止时释放全部资源；坏掉的试用在投递任何工作之前就拒绝。
 *
 * @module @veren/game-runner/tests/license-run
 */

import type { Plugin } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it } from 'vitest'
import type { TrialLimits } from '@veren/game-domain'
import { installLicenseSeams, type PluginFactsPort, type PluginScopeOutcome } from '../src/license-scope.ts'
import type { LicenseSnapshot, RunnerLicense } from '../src/license-plan.ts'
import { bootHost, runNow, startRun, wait } from './host.ts'

afterEach(() => {
  installLicenseSeams(undefined)
})

/** One licence for the fake probe package. 假探针包的一份授权。 */
function licenseOf(version = '1.0.0'): RunnerLicense {
  return { packageName: '@test/probe', version, tools: [{ name: 'license_probe' }], skills: [] }
}

/** A snapshot for the given trial caps. 给定试用上限的快照。 */
function snapshotOf(trial?: TrialLimits, trialWorkspace?: string): LicenseSnapshot {
  return {
    personId: 'person-a', preset: 'standard', profession: 'researcher', focus: 500,
    licenses: [licenseOf()], skills: [],
    ...trial === undefined ? {} : { trial, ...trialWorkspace === undefined ? {} : { trialWorkspace } },
  }
}

/** A plugin module that registers the probe tool. 注册探针工具的插件模块。 */
function moduleOf(): Plugin {
  return {
    name: 'probe-plugin',
    apply: (pluginCtx: { readonly tools: { register(definition: { readonly name: string }): () => void } }): void => {
      pluginCtx.tools.register({ name: 'license_probe' })
    },
  } as unknown as Plugin
}

/** A fact port that installs the probe package at the given version. 按给定版本安装探针包的查询端口。 */
function factsOf(version = '1.0.0'): PluginFactsPort {
  return { installed: async packageName => packageName === '@test/probe' ? { version, module: moduleOf() } : undefined }
}

describe('license-driven runs', () => {
  it('installs the licensed plugin, records run.pluginScope and releases it when the goal stops', async () => {
    const host = await bootHost()
    try {
      const reported: PluginScopeOutcome[] = []
      installLicenseSeams({ snapshotOf: async () => snapshotOf(), facts: factsOf(), report: outcome => { reported.push(outcome) } })
      const started = await startRun(host)
      expect(started.tick.kind).toBe('dispatched')
      const fake = host.state.agents.get(started.run.sessionId)
      expect(fake?.visible()).toContain('license_probe')
      const fact = await host.kernel.lastFact(started.run.id, 'run.pluginScope')
      expect(fact).toMatchObject({
        runId: started.run.id, personId: 'person-a',
        installed: [{ packageName: '@test/probe', version: '1.0.0', tools: ['license_probe'] }],
      })
      expect(reported[0]).toMatchObject({ status: 'installed', personId: 'person-a' })
      expect(reported[0]?.record?.installed).toEqual([{ packageName: '@test/probe', version: '1.0.0', tools: ['license_probe'] }])
      await host.service.stopGoal(started.goal.id)
      expect(fake?.visible()).not.toContain('license_probe')
    } finally {
      await host.cleanup()
    }
  })

  it('refuses a trial workspace outside its root before any session is created', async () => {
    const host = await bootHost()
    try {
      installLicenseSeams({
        snapshotOf: async () => snapshotOf(
          { trialTokens: 100, trialMinutes: 1, workspace: 'trial-restricted', tools: ['license_probe'] }, host.directory,
        ),
        facts: factsOf(),
      })
      const started = await startRun(host, '/tmp/not-the-trial-root')
      expect(started.tick.kind).toBe('failed')
      expect(host.state.creates).toEqual([])
      expect((await runNow(host, started.run.id)).lastError).toMatch(/outside the trial root/)
    } finally {
      await host.cleanup()
    }
  })

  it('fails a trial run whose deadline passes and releases its scope', async () => {
    const host = await bootHost()
    try {
      installLicenseSeams({
        snapshotOf: async () => snapshotOf(
          { trialTokens: 100, trialMinutes: 0, workspace: 'trial-restricted', tools: ['license_probe'] }, host.directory,
        ),
        facts: factsOf(),
      })
      const started = await startRun(host, host.directory)
      expect(started.tick.kind).toBe('dispatched')
      const fake = host.state.agents.get(started.run.sessionId)
      expect(fake?.visible()).toContain('license_probe')
      await wait(60)
      const run = await runNow(host, started.run.id)
      expect(run.state).toBe('failed')
      expect(run.lastError).toMatch(/trial deadline/)
      expect(fake?.visible()).not.toContain('license_probe')
    } finally {
      await host.cleanup()
    }
  })

  it('fails the run loud when the licence snapshot disappears during assembly', async () => {
    const host = await bootHost()
    try {
      const reported: PluginScopeOutcome[] = []
      installLicenseSeams({ snapshotOf: async () => undefined, facts: factsOf(), report: outcome => { reported.push(outcome) } })
      const started = await startRun(host)
      expect(started.tick.kind).toBe('failed')
      const run = await runNow(host, started.run.id)
      expect(['retryable', 'failed']).toContain(run.state)
      expect(host.state.creates).toEqual([])
      expect((await runNow(host, started.run.id)).lastError).toMatch(/no plugin licence snapshot/)
      expect(reported).toEqual([])
    } finally {
      await host.cleanup()
    }
  })
})
