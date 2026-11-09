/**
 * One agent scope may assemble only one version of a package. The guard remembers what each
 * scope already assembled, so a second version is refused instead of mixing two versions
 * of one plugin in a single cordis tree.
 *
 * 一个 agent 作用域只能装配同一包的一个版本。守卫记住每个作用域已装配的内容，第二个版本因此被拒绝，而不是在
 * 同一棵 cordis 树里混装同一插件的两个版本。
 *
 * @module @veren/game-runner/license-version-guard
 */

import type { RunnerLicense } from './license-plan.ts'
import type { ToolScopeTarget } from './tool-scope.ts'
import { PluginScopeError } from './license-codes.ts'

/** The versions each agent scope already assembled, so one scope never mixes two versions of a package. 每个 agent 作用域已装配的版本，一个作用域因此绝不混装同一包的两个版本。 */
const scopeVersions = new WeakMap<object, Map<string, string>>()

/** Refuse a second version of a package this agent scope already assembled. 拒绝本作用域已装配过的同一包的第二个版本。 */
export function assertNoVersionConflict(target: ToolScopeTarget, license: RunnerLicense): void {
  const existing = scopeVersions.get(target.ctx)?.get(license.packageName)
  if (existing === undefined || existing === license.version) return
  throw new PluginScopeError('PLUGIN_VERSION_CONFLICT', `this agent scope already assembled ${license.packageName}@${existing}, not ${license.version}`, {
    packageName: license.packageName, assembled: existing, licensed: license.version,
  })
}

/** Remember one version after a successful assembly. 成功装配后记住该版本。 */
export function rememberVersion(target: ToolScopeTarget, license: RunnerLicense): void {
  const byPackage = scopeVersions.get(target.ctx) ?? new Map<string, string>()
  byPackage.set(license.packageName, license.version)
  scopeVersions.set(target.ctx, byPackage)
}
