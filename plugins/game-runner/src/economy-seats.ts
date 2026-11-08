/**
 * The bounded-run seat registry of the plugin economy. A seat belongs to one *run*, not
 * to one person: the same person may hold two concurrent trials at different versions and
 * workspaces, and a terminal state releases exactly the run that reached it. A person
 * index exists only for the legacy people-keyed lookups the character side still calls.
 *
 * 插件经济的受限运行席位登记表。席位属于一次*运行*，而不是一个人：同一个人可以同时持有不同版本与工作区的两个
 * 试用，终局只释放到达终局的那一个 run。人物索引只为角色侧仍调用的旧「按人查找」保留。
 *
 * @module @veren/game-runner/economy-seats
 */

import { isAbsolute, resolve } from 'node:path'
import type { TrialSeat } from './character-economy.ts'

/** Resolve one bounded-run workspace the way the runner resolves a goal workspace: empty falls back to the runner cwd, relative resolves under it, absolute is kept. 按运行器解析目标工作区的同一规则解析受限工作区：空值回退 cwd、相对值在其下解析、绝对值原样保留。 */
export function absoluteWorkspace(cwd: string, workspace: string): string {
  const requested = workspace.trim()
  if (requested === '') return cwd
  return isAbsolute(requested) ? requested : resolve(cwd, requested)
}

/** The seats of all bounded runs this process knows, indexed by run and by person. 本进程已知的全部受限运行席位，按 run 与按人索引。 */
export class SeatRegistry {
  private readonly byRun = new Map<string, TrialSeat>()
  /** Insertion-ordered run ids per person; the last one is the most recently started. 每人按插入顺序的 run id；最后一个是最近启动的。 */
  private readonly byPerson = new Map<string, string[]>()

  /** Register the seat of one run; a repeated registration replaces the same run only. 登记一次运行的席位；重复登记只替换同一个 run。 */
  add(runId: string, seat: TrialSeat): void {
    this.byRun.set(runId, seat)
    const runs = this.byPerson.get(seat.personId) ?? []
    if (!runs.includes(runId)) {
      runs.push(runId)
      this.byPerson.set(seat.personId, runs)
    }
  }

  /** The seat of one exact run. 某个确切运行的席位。 */
  seatOfRun(runId: string): TrialSeat | undefined {
    return this.byRun.get(runId)
  }

  /** The most recently started seat of one person, for the legacy people-keyed callers. 某人最近启动的席位，供旧「按人」调用方使用。 */
  seatOfPerson(personId: string): TrialSeat | undefined {
    const runs = this.byPerson.get(personId)
    const runId = runs?.[runs.length - 1]
    return runId === undefined ? undefined : this.byRun.get(runId)
  }

  /** Drop exactly one run's seat and its person index entry. 恰好丢弃一次运行的席位及其人物索引项。 */
  forget(runId: string): TrialSeat | undefined {
    const seat = this.byRun.get(runId)
    if (seat === undefined) return undefined
    this.byRun.delete(runId)
    const runs = (this.byPerson.get(seat.personId) ?? []).filter(id => id !== runId)
    if (runs.length === 0) this.byPerson.delete(seat.personId)
    else this.byPerson.set(seat.personId, runs)
    return seat
  }

  /** Every live seat, run id first. 全部存活席位，run id 在前。 */
  entries(): readonly (readonly [string, TrialSeat])[] {
    return [...this.byRun.entries()]
  }

  /** How many seats are live. 存活席位数量。 */
  get size(): number {
    return this.byRun.size
  }

  /** Drop everything. 清空全部。 */
  clear(): void {
    this.byRun.clear()
    this.byPerson.clear()
  }
}

/** Persist one seat as the `run.pluginRun` payload, so a restart can rebuild it exactly. 把席位落盘为 `run.pluginRun` 载荷，重启因此能精确重建。 */
export function seatFactOf(seat: TrialSeat, workspace: string): Readonly<Record<string, unknown>> {
  return {
    kind: seat.kind, runKey: seat.runKey, personId: seat.personId, offerName: seat.offerName, version: seat.version,
    workspace, workspaceRoot: seat.workspaceRoot,
    limits: {
      trialTokens: seat.limits.trialTokens, trialMinutes: seat.limits.trialMinutes,
      workspace: seat.limits.workspace, tools: seat.limits.tools,
    },
    license: {
      packageName: seat.license.packageName, version: seat.license.version,
      tools: seat.license.tools.map(tool => ({ name: tool.name })),
      skills: seat.license.skills.map(skill => ({
        id: skill.id, plugin: skill.plugin, name: skill.name, minProficiency: skill.minProficiency,
        levelSteps: skill.levelSteps, ...skill.budgetBonusBp === undefined ? {} : { budgetBonusBp: skill.budgetBonusBp },
        ...skill.checks === undefined ? {} : { checks: skill.checks },
      })),
    },
  }
}

/**
 * Rebuild one seat from its persisted `run.pluginRun` fact. Only a fact that carries the
 * full seat (license, limits, workspace) can be rebuilt; an old partial fact stays
 * unrestored so the run fails loud instead of assembling an unknown offer.
 * 从落盘的 `run.pluginRun` 事实重建一个席位。只有携带完整席位（授权、上限、工作区）的事实可重建；旧的残缺事实
 * 保持未恢复，运行因此大声失败，而不是装配一个未知商品。
 * @param fact - the persisted fact record.
 * @param cwd - the runner cwd for a relative workspace.
 * @returns the seat, or undefined when the fact cannot rebuild one.
 */
export function seatFromFact(fact: Readonly<Record<string, unknown>> | undefined, cwd: string): TrialSeat | undefined {
  if (fact === undefined) return undefined
  const license = recordOf(fact['license'])
  const limits = recordOf(fact['limits'])
  const kind = fact['kind']
  const runKey = fact['runKey']
  const personId = fact['personId']
  const offerName = fact['offerName']
  const version = fact['version']
  if ((kind !== 'trial' && kind !== 'testcase') || !isText(runKey) || !isText(personId) || !isText(offerName) || !isText(version)) return undefined
  if (license === undefined || limits === undefined || !isText(license['packageName']) || !isText(license['version'])) return undefined
  const workspace = typeof fact['workspace'] === 'string' ? fact['workspace'] : ''
  const workspaceRoot = typeof fact['workspaceRoot'] === 'string' && fact['workspaceRoot'] !== ''
    ? fact['workspaceRoot'] : absoluteWorkspace(cwd, workspace)
  return {
    kind, runKey, personId, offerName, version,
    license: {
      packageName: license['packageName'], version: license['version'],
      tools: toolFacts(license['tools']), skills: skillFacts(license['skills']),
    },
    limits: {
      trialTokens: numberOr(limits['trialTokens'], 0), trialMinutes: numberOr(limits['trialMinutes'], 0),
      workspace: 'trial-restricted',
      tools: textList(limits['tools']),
    },
    workspaceRoot,
  }
}

/** Whether one value is a non-empty string. 某个值是否非空字符串。 */
function isText(value: unknown): value is string {
  return typeof value === 'string' && value !== ''
}

/** Read one record field as a plain record. 把一个记录字段读成普通记录。 */
function recordOf(value: unknown): Readonly<Record<string, unknown>> | undefined {
  return typeof value === 'object' && value !== null ? value as Readonly<Record<string, unknown>> : undefined
}

/** Read a numeric field with a fallback. 读取数值字段并回退。 */
function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

/** Read a string list field. 读取字符串列表字段。 */
function textList(value: unknown): readonly string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

/** Rebuild the tool facts of one persisted license. 重建一份落盘授权的工作具事实。 */
function toolFacts(value: unknown): TrialSeat['license']['tools'] {
  return Array.isArray(value)
    ? value.map(item => ({ name: recordOf(item)?.['name'] })).filter((item): item is { readonly name: string } => isText(item.name))
    : []
}

/** Rebuild the skill facts of one persisted license. 重建一份落盘授权的技能事实。 */
function skillFacts(value: unknown): TrialSeat['license']['skills'] {
  if (!Array.isArray(value)) return []
  const skills: TrialSeat['license']['skills'][number][] = []
  for (const item of value) {
    const record = recordOf(item)
    if (record === undefined || !isText(record['id']) || !isText(record['plugin']) || !isText(record['name'])) continue
    skills.push({
      id: record['id'], plugin: record['plugin'], name: record['name'],
      minProficiency: numberOr(record['minProficiency'], 0), levelSteps: stepsOf(record['levelSteps']),
      ...record['budgetBonusBp'] === undefined ? {} : { budgetBonusBp: numberOr(record['budgetBonusBp'], 0) },
      ...record['checks'] === undefined ? {} : { checks: textList(record['checks']) },
    })
  }
  return skills
}

/** Rebuild the numeric level steps of one persisted skill. 重建一份落盘技能的数值等级步骤。 */
function stepsOf(value: unknown): Readonly<Record<number, readonly string[]>> {
  const record = recordOf(value)
  const steps: Record<number, readonly string[]> = {}
  for (const [key, item] of Object.entries(record ?? {})) {
    const level = Number(key)
    if (Number.isInteger(level)) steps[level] = textList(item)
  }
  return steps
}
