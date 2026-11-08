/**
 * License-driven assembly: the host installs exactly the licensed versions, proves the
 * declared tools really appear, records the fact, and uninstalls everything in reverse
 * when a version, an install or a declared tool does not match. A trial must also prove
 * its whitelist before anything is installed.
 *
 * license 驱动装配：宿主只安装已授权的确切版本，证明声明的工具确实出现，记录事实，并在版本、安装或声明工具
 * 不匹配时逆序卸载全部已装内容。试用还必须在安装任何东西之前证明其白名单。
 *
 * @module @veren/game-runner/tests/license-scope
 */

import type { Plugin } from '@deepseek-ai/cordis'
import { describe, expect, it } from 'vitest'
import type { TrialLimits } from '@veren/game-domain'
import {
  applyLicenseScope, PluginScopeError, type PluginFactsPort,
} from '../src/license-scope.ts'
import type { LicenseSnapshot, RunnerLicense } from '../src/license-plan.ts'
import { fakeAgentOf } from './host.ts'

/** One licence for a fake package. 一个假包的一份授权。 */
function licenseOf(packageName: string, version: string, tools: readonly string[]): RunnerLicense {
  return { packageName, version, tools: tools.map(name => ({ name })), skills: [] }
}

/** One fake person's licence snapshot. 一个假人物的授权快照。 */
function snapshotOf(licenses: readonly RunnerLicense[], trial?: TrialLimits): LicenseSnapshot {
  return {
    personId: 'person-a', preset: 'standard', profession: 'researcher', focus: 500,
    licenses, skills: [], ...trial === undefined ? {} : { trial, trialWorkspace: '/trial-root' },
  }
}

/** A plugin module that registers its tools, or refuses activation when asked. 注册其工具、或按需拒绝激活的插件模块。 */
function moduleOf(tools: readonly string[], refuses = false): Plugin {
  return {
    name: 'fixture-plugin',
    apply: (pluginCtx: { readonly tools: { register(definition: { readonly name: string }): () => void } }): void => {
      if (refuses) throw new Error('fixture refuses activation')
      for (const tool of tools) pluginCtx.tools.register({ name: tool })
    },
  } as unknown as Plugin
}

/** A fact port over fixed install rows. 基于固定安装行的查询端口。 */
function factsOf(rows: Readonly<Record<string, { readonly version: string; readonly module: Plugin }>>): PluginFactsPort {
  return { installed: async packageName => rows[packageName] }
}

/** One fake agent scope, with the tool names it currently exposes. 一个假 agent 作用域及其当前暴露的工具名。 */
function scopeOf(): { readonly target: Parameters<typeof applyLicenseScope>[0]; readonly visible: () => readonly string[] } {
  const fake = fakeAgentOf('session-1')
  return { target: { ctx: fake.agent.ctx, session: { id: 'session-1' } }, visible: fake.visible }
}

describe('license-driven assembly', () => {
  it('installs the licensed version, proves its tool and records the fact', async () => {
    const scope = scopeOf()
    const before = scope.visible()
    const applied = await applyLicenseScope(scope.target, snapshotOf([licenseOf('@test/probe', '1.0.0', ['license_probe'])]), factsOfFor(), 'run-1', 100)
    expect(scope.visible()).toContain('license_probe')
    expect(applied.record.installed).toEqual([{ packageName: '@test/probe', version: '1.0.0', tools: ['license_probe'] }])
    expect(applied.record.visibleBefore).toEqual(before)
    expect(applied.record.appliedAt).toBe(100)
    applied.dispose()
    expect(scope.visible()).toEqual(before)
  })

  it('refuses a version this host does not have installed', async () => {
    const scope = scopeOf()
    await expect(applyLicenseScope(scope.target, snapshotOf([licenseOf('@test/probe', '1.0.0', ['license_probe'])]) as LicenseSnapshot, factsOfFor('2.0.0'), 'run-2', 100))
      .rejects.toMatchObject({ code: 'PLUGIN_VERSION_INCOMPATIBLE', details: { licensed: '1.0.0', installed: '2.0.0' } })
    expect(scope.visible()).not.toContain('license_probe')
  })

  it('refuses a package this host does not install', async () => {
    const scope = scopeOf()
    await expect(applyLicenseScope(scope.target, snapshotOf([licenseOf('@test/missing', '1.0.0', ['license_probe'])]), { installed: async () => undefined }, 'run-3', 100))
      .rejects.toMatchObject({ code: 'PLUGIN_NOT_INSTALLED' })
  })

  it('refuses a declared tool the plugin never registered, uninstalling it again', async () => {
    const scope = scopeOf()
    const before = scope.visible()
    const facts: PluginFactsPort = { installed: async () => ({ version: '1.0.0', module: moduleOf(['other_tool']) }) }
    await expect(applyLicenseScope(scope.target, snapshotOf([licenseOf('@test/probe', '1.0.0', ['license_probe'])]), facts, 'run-4', 100))
      .rejects.toMatchObject({ code: 'PLUGIN_TOOL_NOT_REGISTERED', details: { missing: 'license_probe' } })
    expect(scope.visible()).toEqual(before)
  })

  it('uninstalls the earlier plugins when a later install refuses activation', async () => {
    const scope = scopeOf()
    const before = scope.visible()
    const facts: PluginFactsPort = {
      installed: async packageName => packageName === '@test/first'
        ? { version: '1.0.0', module: moduleOf(['license_first']) }
        : { version: '1.0.0', module: moduleOf([], true) },
    }
    const licenses = [licenseOf('@test/first', '1.0.0', ['license_first']), licenseOf('@test/second', '1.0.0', ['license_second'])]
    await expect(applyLicenseScope(scope.target, snapshotOf(licenses), facts, 'run-5', 100))
      .rejects.toMatchObject({ code: 'PLUGIN_NOT_INSTALLED' })
    expect(scope.visible()).toEqual(before)
    expect(scope.visible()).not.toContain('license_first')
  })

  it('refuses a trial tool outside the trial whitelist before installing anything', async () => {
    const scope = scopeOf()
    const before = scope.visible()
    const trial: TrialLimits = { trialTokens: 100, trialMinutes: 1, workspace: 'trial-restricted', tools: ['other_tool'] }
    await expect(applyLicenseScope(scope.target, snapshotOf([licenseOf('@test/probe', '1.0.0', ['license_probe'])], trial), factsOfFor(), 'run-6', 100))
      .rejects.toBeInstanceOf(PluginScopeError)
    await expect(applyLicenseScope(scope.target, snapshotOf([licenseOf('@test/probe', '1.0.0', ['license_probe'])], trial), factsOfFor(), 'run-7', 100))
      .rejects.toMatchObject({ code: 'PLUGIN_PERMISSION_DENIED' })
    expect(scope.visible()).toEqual(before)
  })

  it('records the trial caps and the deadline a trial must finish before', async () => {
    const scope = scopeOf()
    const trial: TrialLimits = { trialTokens: 120, trialMinutes: 2, workspace: 'trial-restricted', tools: ['license_probe'] }
    const applied = await applyLicenseScope(scope.target, snapshotOf([licenseOf('@test/probe', '1.0.0', ['license_probe'])], trial), factsOfFor(), 'run-8', 1_000)
    expect(applied.record.trial).toEqual({ tokenBudget: 120, minutes: 2, deadline: 121_000, workspace: 'trial-restricted' })
    expect(applied.trialDeadline).toBe(121_000)
    applied.dispose()
  })
})

/** The default install row: the probe package at 1.0.0 registering its declared tool. 默认安装行：探针包 1.0.0 注册其声明工具。 */
function factsOfFor(version = '1.0.0'): PluginFactsPort {
  return factsOf({ '@test/probe': { version, module: moduleOf(['license_probe']) } })
}
