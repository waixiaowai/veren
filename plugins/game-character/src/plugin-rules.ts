/**
 * Plugin-economy rules, pure and deterministic: which packages may never become goods,
 * what makes an offer publishable, when an upgrade is inside the free maintenance range,
 * and which textbook base tools must not be resold.
 *
 * Every rule returns a problem list instead of throwing; the caller turns a non-empty
 * list into one structured 422 refusal, so the browser and tests read the same reasons.
 *
 * 插件经济规则，纯粹且确定：哪些包永不成为商品、商品何时可公开、升级何时落在免费维护范围、哪些基础工具
 * 不得转售。
 *
 * 每条规则返回问题清单而不抛错；调用方把非空清单变成一个结构化 422 拒绝，因此浏览器与测试读到同一套原因。
 *
 * @module @veren/game-character/plugin-rules
 */

import type { PluginFactsEntry, PluginPermissionFact, PluginToolFact } from './plugin-facts.ts'

/** Every offer status. 全部商品状态。 */
export type OfferStatus = 'pending-owner' | 'draft' | 'public' | 'delisted' | 'suspended'

/** One offer policy, as stored and snapshotted by an order. 一套商品政策，按存储形态并被订单快照。 */
export interface OfferPolicy {
  readonly priceVc: number
  readonly trialTokens: number
  readonly trialMinutes: number
  readonly upgradeNotes: string
}

/** Package-name prefixes the host owns as base capability and therefore never sells. 宿主作为基础能力拥有、因此永不出售的包名前缀。 */
export const BASE_PACKAGE_PREFIXES: readonly string[] = [
  '@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', '@deepseek-ai/dsh-tool-',
]

/** The toolbox every preset is born with; a goods offer may never resell one of these names. 每个 preset 出生即有的工具箱；商品绝不能转售其中任何名字。 */
export const BASE_TOOL_NAMES: ReadonlySet<string> = new Set([
  'read', 'write', 'edit', 'glob', 'grep', 'pwsh', 'todo_write', 'todo_read',
  'web_search', 'web_fetch', 'job_list', 'job_output', 'job_kill',
])

/** Whether one package name is host base capability rather than sellable content. 某个包名是否属于宿主机基础能力而非可售内容。 */
export function isBaseHostPackage(packageName: string): boolean {
  const name = packageName.trim()
  if (name === '') return true
  return BASE_PACKAGE_PREFIXES.some(prefix => name === prefix || name.startsWith(`${prefix}`))
}

/** Whether one package name is a plausible goods offer (non-empty, not host base). 某个包名是否可能是商品（非空、非宿主基础包）。 */
export function isSellablePackageName(packageName: string): boolean {
  return /^[a-z0-9@][a-z0-9@/._-]{1,198}$/i.test(packageName) && !isBaseHostPackage(packageName)
}

/** Whether an offer status may appear in the public store. 某个商品状态是否可以出现在公开商店。 */
export function isPubliclyListable(status: string): boolean {
  return status === 'public'
}

/** The status a freshly observed plugin must hold: no verified author means pending-owner. 新观察到的插件必须持有的状态：无认证作者即待归属。 */
export function statusForUnclaimedOffer(authorVerified: boolean): OfferStatus {
  return authorVerified ? 'draft' : 'pending-owner'
}

/** The problems that keep a freshly observed plugin at draft, derived only from host facts. 让新观察插件停留在草稿的问题，只来自宿主事实。 */
export function observationProblems(entry: PluginFactsEntry): readonly string[] {
  const problems: string[] = [...entry.draftProblems]
  if (entry.version.trim() === '') problems.push('missing-version')
  if (typeof entry.permissions !== 'object' || entry.permissions.declared !== true) problems.push('missing-permissions')
  if (entry.compatibility.dsh.trim() === '') problems.push('missing-compatibility')
  return problems
}

/** Whether a permission declaration is present and well formed. 权限声明是否存在且形状正确。 */
export function permissionsDeclared(permissions: PluginPermissionFact): boolean {
  if (permissions.declared !== true) return false
  return Array.isArray(permissions.credentials) && Array.isArray(permissions.network)
}

/** The problems that keep an offer unpublishable; empty means it may go public. 使商品不可公开的问题；为空即可公开。 */
export function publishProblems(input: {
  readonly authorVerified: boolean
  readonly versionExists: boolean
  readonly versionTools: readonly PluginToolFact[]
  readonly hostTools: readonly string[]
  readonly permissions: PluginPermissionFact
  readonly compatibilityDsh: string
  readonly policy: OfferPolicy
}): readonly string[] {
  const problems: string[] = []
  if (!input.authorVerified) problems.push('author-not-verified')
  if (!input.versionExists) problems.push('version-missing')
  if (input.policy.priceVc <= 0) problems.push('price-not-positive')
  if (input.policy.trialTokens <= 0) problems.push('trial-tokens-not-positive')
  if (input.policy.trialMinutes <= 0) problems.push('trial-minutes-not-positive')
  if (input.policy.upgradeNotes.trim() === '') problems.push('upgrade-notes-missing')
  if (!permissionsDeclared(input.permissions)) problems.push('permissions-missing')
  if (input.compatibilityDsh.trim() === '') problems.push('compatibility-missing')
  const hostTools = new Set(input.hostTools)
  for (const tool of input.versionTools) {
    if (BASE_TOOL_NAMES.has(tool.name)) problems.push(`base-tool-resold:${tool.name}`)
    else if (input.hostTools.length > 0 && !hostTools.has(tool.name)) problems.push(`tool-not-registered:${tool.name}`)
  }
  return problems
}

/** Parse the numeric triple of a semantic version, ignoring any pre-release suffix. 解析语义化版本的数字三元组，忽略预发布后缀。 */
export function semverTripleOf(version: string): readonly [number, number, number] | undefined {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version.trim())
  if (match === null) return undefined
  const [, major = '0', minor = '0', patch = '0'] = match
  return [Number(major), Number(minor), Number(patch)]
}

/**
 * Compare two semantic versions by their numeric triple exactly as the domain's
 * `upgradeOptions` does: a non-version sorts lowest, and a pre-release suffix is ignored.
 * 按数字三元组比较两个语义化版本，与 domain `upgradeOptions` 完全一致：非版本号排最低，预发布后缀忽略。
 * @param left - the left version.
 * @param right - the right version.
 * @returns negative, zero or positive in the usual ordering.
 */
export function compareSemver(left: string, right: string): number {
  const first = semverTripleOf(left) ?? [0, 0, 0]
  const second = semverTripleOf(right) ?? [0, 0, 0]
  for (let index = 0; index < 3; index += 1) {
    const delta = (first[index] ?? 0) - (second[index] ?? 0)
    if (delta !== 0) return delta
  }
  return 0
}

/** Parse the major number of a semver-ish version; null when it cannot be read. 解析形如语义化版本的 major 号；读不出为 null。 */
export function majorOf(version: string): number | null {
  const match = /^(\d+)(?:\.\d+)*/.exec(version.trim())
  return match === null ? null : Number(match[1])
}

/**
 * Whether one upgrade sits inside the initial purchase's free maintenance range. The
 * contract rule is "same major version upgraded for free, a new major needs a paid order";
 * unreadable versions are never assumed free.
 * 一次升级是否落在初次购买的免费维护范围。契约规则是"同一 major 免费升级，新 major 需付费订单"；
 * 版本读不出时绝不假定免费。
 * @param fromVersion - the version currently licensed.
 * @param toVersion - the version the buyer wants.
 * @returns true when no new payment is required.
 */
export function upgradeIsFree(fromVersion: string, toVersion: string): boolean {
  const from = majorOf(fromVersion)
  const to = majorOf(toVersion)
  return from !== null && to !== null && from === to
}

/** Serialize one policy for an order snapshot. 把一套政策序列化为订单快照。 */
export function policyJsonOf(policy: OfferPolicy): string {
  return JSON.stringify(policy)
}

/** Read one policy snapshot back; malformed history reads as zeros rather than inventing terms. 读回政策快照；畸形历史读作零而不是编造条款。 */
export function policyOfJson(json: string): OfferPolicy {
  try {
    const parsed = JSON.parse(json) as Partial<OfferPolicy>
    return {
      priceVc: numberOrZero(parsed.priceVc), trialTokens: numberOrZero(parsed.trialTokens),
      trialMinutes: numberOrZero(parsed.trialMinutes), upgradeNotes: typeof parsed.upgradeNotes === 'string' ? parsed.upgradeNotes : '',
    }
  } catch {
    return { priceVc: 0, trialTokens: 0, trialMinutes: 0, upgradeNotes: '' }
  }
}

/** Coerce one possibly-missing number to zero. 把可能缺失的数字归零。 */
function numberOrZero(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0
}
