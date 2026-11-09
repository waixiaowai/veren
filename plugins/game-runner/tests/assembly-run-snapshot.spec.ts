/**
 * Assembly must resolve the licence snapshot from the run's own pin, exactly like the
 * planner does. A concurrent second trial of the same person publishes another seat; if the
 * worker fell back to the people-keyed snapshot it would assemble the wrong version even
 * though the plan was right. These cases boot the real worker over a real kernel and prove
 * both the pinned path and the explicit last-resort fallback.
 *
 * 装配必须像 planner 一样按运行自己的 pin 解析授权快照。同人并发的第二个试用会发布另一个席位；若执行者回落到
 * 按人快照，即使计划正确也会装配错版本。这些用例在真实内核上启动真实执行者，证明按 pin 路径与显式的最后回退。
 *
 * @module @veren/game-runner/tests/assembly-run-snapshot
 */

import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Plugin } from '@deepseek-ai/cordis'
import type { TrialLimits } from '@veren/game-domain'
import { installLicenseSeams, type LicenseSnapshot, type PluginFactsPort } from '../src/license-scope.ts'
import type { RunnerLicense } from '../src/license-plan.ts'
import { seatFactOf } from '../src/economy-seats.ts'
import type { TrialSeat } from '../src/character-economy.ts'
import { bootHost, runNow, type TestHost } from './host.ts'

/** One licence for the fake probe package at one version. 假 probe 包某版本的一份授权。 */
function licenseOf(version: string): RunnerLicense {
  return { packageName: '@test/probe', version, tools: [{ name: 'license_probe' }], skills: [] }
}

/** One trial seat for the fake package at one version and workspace root. 假包某版本与工作区根的一个试用席位。 */
function seatOf(version: string, workspaceRoot: string, trialId: string): TrialSeat {
  const limits: TrialLimits = { trialTokens: 120, trialMinutes: 5, workspace: 'trial-restricted', tools: ['license_probe'] }
  return { kind: 'trial', runKey: trialId, personId: 'person-a', offerName: '@test/probe', version, license: licenseOf(version), limits, workspaceRoot }
}

/** One snapshot whose licences carry the given version and trial caps. 携带给定版本与试用上限的授权快照。 */
function snapshotOf(version: string, trialWorkspace: string): LicenseSnapshot {
  const limits: TrialLimits = { trialTokens: 120, trialMinutes: 5, workspace: 'trial-restricted', tools: ['license_probe'] }
  return {
    personId: 'person-a', preset: 'standard', profession: 'researcher', focus: 500, licenses: [licenseOf(version)], skills: [],
    trial: limits, trialWorkspace,
  }
}

/** A plugin module that registers the probe tool. 注册 probe 工具的一个插件模块。 */
function moduleOf(): Plugin {
  return {
    name: 'probe-plugin',
    apply: (pluginCtx: { readonly tools: { register(definition: { readonly name: string }): () => void } }): void => {
      pluginCtx.tools.register({ name: 'license_probe' })
    },
  } as unknown as Plugin
}

/** A facts port that reports the version the last snapshot resolution selected. 报告最近一次快照解析所选版本的事实端口。 */
function factsOf(selection: { version: string }): PluginFactsPort {
  return { installed: async () => ({ version: selection.version, module: moduleOf() }) }
}

/** Start one pinned bounded goal and dispatch it on the real host. 在真实宿主上启动并派发一个带 pin 的受限目标。 */
async function startPinned(host: TestHost, pin: TrialSeat, workspace: string) {
  return await host.service.start({
    title: 'pinned trial', description: 'assemble the licensed pin', acceptance: ['out.md'],
    createdBy: 'person-a', workspace, pluginSeat: seatFactOf(pin, workspace),
  })
}

describe('assembly resolves the run own snapshot', () => {
  it('assembles the pinned version even though the people-keyed snapshot is another version', async () => {
    const host = await bootHost()
    const root = await mkdtemp(join(tmpdir(), 'assembly-pin-'))
    const selection = { version: '' }
    try {
      await mkdir(join(root, 'work'), { recursive: true })
      const pin = seatOf('0.3.0', join(root, 'work'), 'trial-pin')
      installLicenseSeams({
        snapshotOf: async () => { selection.version = '0.4.0'; return snapshotOf('0.4.0', join(root, 'work')) },
        snapshotOfRun: async (_runId, _personId, rawPin) => {
          const pinRecord = typeof rawPin === 'string' ? JSON.parse(rawPin) as Readonly<Record<string, unknown>> : rawPin as Readonly<Record<string, unknown>> | undefined
          expect(pinRecord?.['version']).toBe('0.3.0')
          selection.version = '0.3.0'
          return snapshotOf('0.3.0', join(root, 'work'))
        },
        facts: factsOf(selection),
      })
      const started = await startPinned(host, pin, join(root, 'work'))
      const scope = await host.kernel.lastFact(started.run.id, 'run.pluginScope')
      expect(scope?.installed).toEqual([{ packageName: '@test/probe', version: '0.3.0', tools: ['license_probe'] }])
      expect((await runNow(host, started.run.id)).plan?.assets?.map(asset => asset.label)).toEqual(['@test/probe@0.3.0'])
    } finally {
      await host.cleanup()
      await rm(root, { recursive: true, force: true })
    }
  })

  it('falls back to the people-keyed snapshot only when no per-run seam exists', async () => {
    const host = await bootHost()
    const root = await mkdtemp(join(tmpdir(), 'assembly-fallback-'))
    const selection = { version: '' }
    try {
      await mkdir(join(root, 'work'), { recursive: true })
      const pin = seatOf('0.3.0', join(root, 'work'), 'trial-fallback')
      installLicenseSeams({
        snapshotOf: async () => { selection.version = '0.4.0'; return snapshotOf('0.4.0', join(root, 'work')) },
        facts: factsOf(selection),
      })
      const started = await startPinned(host, pin, join(root, 'work'))
      const scope = await host.kernel.lastFact(started.run.id, 'run.pluginScope')
      expect(scope?.installed).toEqual([{ packageName: '@test/probe', version: '0.4.0', tools: ['license_probe'] }])
    } finally {
      await host.cleanup()
      await rm(root, { recursive: true, force: true })
    }
  })

  it('never silently assembles another run seat when both snapshot sources answer nothing', async () => {
    const host = await bootHost()
    const root = await mkdtemp(join(tmpdir(), 'assembly-none-'))
    try {
      await mkdir(join(root, 'work'), { recursive: true })
      const pin = seatOf('0.3.0', join(root, 'work'), 'trial-none')
      let calls = 0
      installLicenseSeams({
        snapshotOf: async () => undefined,
        snapshotOfRun: async () => {
          calls += 1
          /** The planner asks first; the worker's assembly pass is the one with no source. planner 先问；执行者的装配轮次才是无来源的那次。 */
          return calls === 1 ? snapshotOf('0.3.0', join(root, 'work')) : undefined
        },
        facts: { installed: async () => undefined },
      })
      const started = await startPinned(host, pin, join(root, 'work'))
      const run = await runNow(host, started.run.id)
      expect((await host.kernel.lastFact(started.run.id, 'run.pluginScope'))).toBeUndefined()
      expect(run.lastError).toMatch(/holds no plugin licence for run/)
    } finally {
      await host.cleanup()
      await rm(root, { recursive: true, force: true })
    }
  })
})
