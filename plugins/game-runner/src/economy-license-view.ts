/**
 * The licence view of the character side: one person's bought licences or one run's live
 * trial seat turned into the runner's licence snapshot, plus the character snapshot port
 * used to verify published bytes. Keeping it apart lets the surface types stay a pure
 * contract file.
 *
 * 角色侧的授权视图：把一个人的已购授权或某次运行进行中的试用席位转成运行器的授权快照，外加用于校验已发布字节
 * 的角色快照端口。单独成文件，让面类型保持纯契约。
 *
 * @module @veren/game-runner/economy-license-view
 */

import type { GameCharacterService } from '@veren/game-character'
import type { PackageSnapshot } from '@veren/game-domain'
import type { LicenseSnapshot, RunnerLicense } from './license-plan.ts'
import type { SnapshotPort } from './license-scope.ts'
import type {
  CharacterEconomy, EconomyCharacterState, EconomyLicense, EconomySkillFact, EconomyWiring,
} from './character-economy.ts'
import { seatFromFact } from './economy-seats.ts'

/** Rebuild a seat from the pin persisted in goal metadata, accepting the stored JSON string or an object. 从目标元数据落盘的 pin 重建席位，接受存储的 JSON 字符串或对象。 */
function seatOfPin(pin: unknown, wiring: Pick<EconomyWiring, 'log'>): ReturnType<typeof seatFromFact> {
  const record = typeof pin === 'string' ? parsePin(pin, wiring) : typeof pin === 'object' && pin !== null ? pin as Readonly<Record<string, unknown>> : undefined
  if (record === undefined) return undefined
  const seat = seatFromFact(record, '')
  /** A bounded run carries a pin; if it cannot be rebuilt the fallback must be visible, never silent. 有界运行携带 pin；无法重建时回退必须可见，绝不静默。 */
  if (seat === undefined) wiring.log('game-runner: a bounded-run seat pin could not be rebuilt; falling back to the person\'s bought licences')
  return seat
}

/** Parse one stored pin JSON; a broken pin is logged by the caller as a missing pin. 解析存储的 pin JSON；坏 pin 由调用方按缺失 pin 记录日志。 */
function parsePin(pin: string, wiring: Pick<EconomyWiring, 'log'>): Readonly<Record<string, unknown>> | undefined {
  try {
    return JSON.parse(pin) as Readonly<Record<string, unknown>>
  } catch (error: unknown) {
    wiring.log(`game-runner: a bounded-run seat pin is malformed: ${String(error)}`)
    return undefined
  }
}

/** Build the snapshot port from the character surface, when it publishes one. 角色面发布快照能力时构建快照端口。 */
export function snapshotPortOf(surface: CharacterEconomy): SnapshotPort | undefined {
  const ensure = surface.plugins?.ensureSnapshot
  const read = surface.plugins?.snapshotOf
  if (ensure === undefined || read === undefined) return undefined
  return {
    ensureSnapshot: (offer: string, version: string): Promise<PackageSnapshot> => ensure.call(surface.plugins, offer, version),
    snapshotOf: (offer: string, version: string): Promise<PackageSnapshot | undefined> => read.call(surface.plugins, offer, version),
  }
}

  /** Derive one person license snapshot; a live trial seat wins over bought licenses, and neither means no snapshot. 推导某人的授权快照；进行中的试用席位优先于已购授权，两者皆无则没有快照。 */
export async function licenseSnapshotOf(
  wiring: Pick<EconomyWiring, 'character' | 'surface' | 'trialSeatOf' | 'seatOfRun' | 'log'>, personId: string,
  runId?: string, pin?: unknown,
): Promise<LicenseSnapshot | undefined> {
  const seat = runId === undefined ? undefined : wiring.seatOfRun?.(runId)
  const pinned = seat === undefined ? seatOfPin(pin, wiring) : undefined
  const resolvedSeat = seat ?? pinned ?? wiring.trialSeatOf(personId)
  const raw = resolvedSeat === undefined ? await boughtLicenses(wiring, personId) : [resolvedSeat.license]
  const licenses = highestLicenseVersions(raw)
  if (licenses.length === 0) return undefined
  const state = await readState(wiring.character, personId)
  if (state === undefined) return undefined
  return {
    personId, preset: state.profession, profession: state.profession, focus: state.attributes.focus,
    licenses, skills: state.skills ?? [],
    ...resolvedSeat === undefined ? {} : { trial: resolvedSeat.limits, trialWorkspace: resolvedSeat.workspaceRoot },
  }
}

async function boughtLicenses(
  wiring: Pick<EconomyWiring, 'surface'>, personId: string,
): Promise<readonly RunnerLicense[]> {
  const plugins = wiring.surface.plugins
  if (plugins === undefined || plugins.licensesOf === undefined) return []
  return (await plugins.licensesOf(personId)).map(license => licenseOf(license.offerName, license))
}

/**
 * Fold one person's licences to the highest version per package. A buyer who upgraded holds
 * several licence rows of one offer; assembling more than one version of a package in one
 * agent scope is a conflict, so the plan keeps exactly the highest and the historical rows
 * stay untouched.
 * 把一个人的授权按包名折叠到最高版本。升级过的买家会持有同一商品的多条授权；在同一 agent 作用域装配同一包的多个
 * 版本会冲突，因此计划只保留最高版本，历史授权行保持不变。
 * @param licenses - personal and studio-shared licences together. 个人授权与工作室共享授权（合并后）。
 * @returns one licence per package, the highest version. 每个包一条授权，取最高版本。
 */
export function highestLicenseVersions(licenses: readonly RunnerLicense[]): readonly RunnerLicense[] {
  const byPackage = new Map<string, RunnerLicense>()
  for (const license of licenses) {
    const existing = byPackage.get(license.packageName)
    if (existing === undefined || compareVersions(license.version, existing.version) > 0) byPackage.set(license.packageName, license)
  }
  return [...byPackage.values()]
}

/** Compare two dotted numeric versions; unparsable text falls back to code-unit order. 比较两个点分数字版本；无法解析时回退码元顺序。 */
function compareVersions(left: string, right: string): number {
  const first = parseVersion(left)
  const second = parseVersion(right)
  if (first === undefined || second === undefined) return left < right ? -1 : left > right ? 1 : 0
  for (let index = 0; index < 3; index += 1) {
    const delta = (first[index] ?? 0) - (second[index] ?? 0)
    if (delta !== 0) return delta
  }
  return 0
}

/** Parse one `x.y.z` version into three numbers, or undefined when it is not that shape. 把 `x.y.z` 版本解析为三个数字，形状不符时为空。 */
function parseVersion(version: string): readonly [number, number, number] | undefined {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/u.exec(version)
  if (match === null) return undefined
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

export function licenseOf(offerName: string, license: EconomyLicense): RunnerLicense {
  return {
    packageName: offerName, version: license.version,
    tools: license.scope.tools.map(tool => ({ name: tool.name })),
    skills: (license.scope.skills ?? []).map(skill => skillSpecOf(skill, offerName)),
  }
}

export function skillSpecOf(skill: EconomySkillFact, offerName: string) {
  return {
    id: skill.id, plugin: offerName, name: skill.name, minProficiency: 0,
    levelSteps: numericSteps(skill.levelSteps),
    ...skill.budgetBp === undefined ? {} : { budgetBonusBp: skill.budgetBp },
    ...skill.checks === undefined ? {} : { checks: skill.checks },
  }
}

function numericSteps(steps: Readonly<Record<string, readonly string[]>>): Readonly<Record<number, readonly string[]>> {
  const numeric: Record<number, readonly string[]> = {}
  for (const [key, value] of Object.entries(steps)) {
    const level = Number(key)
    if (Number.isInteger(level)) numeric[level] = value
  }
  return numeric
}

async function readState(character: GameCharacterService, personId: string): Promise<EconomyCharacterState | undefined> {
  try {
    const reads = character.reads as unknown as {
      state(personId: string): Promise<Partial<EconomyCharacterState> & { readonly attributes?: { readonly focus?: number } } | undefined>
    } | undefined
    if (reads === undefined) return undefined
    const raw = await reads.state(personId)
    if (raw === undefined || raw === null) return undefined
    return { profession: typeof raw.profession === 'string' ? raw.profession : '', attributes: { focus: raw.attributes?.focus ?? 0 }, skills: raw.skills ?? [] }
  } catch (error: unknown) {
    void error
    return undefined
  }
}
