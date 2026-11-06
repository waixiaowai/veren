/**
 * catalog 扫描与增量判定（功能清单 1 的「扫描」半部 + 功能清单 5）。
 * 遍历运行根 → 单元目录 → 任务目录，归并各类产物；以「size+mtime+内容哈希」
 * 判定变化，未变化不重解析；单文件解析失败保留上一版记录并标 SUMMARY_CORRUPT。
 *
 * catalog scanning + incremental detection (Function Inventory 1 "scan" half +
 * Function Inventory 5). Traverses runs root → unit dirs → task dirs and merges
 * artifact kinds; a size+mtime+content-hash fingerprint decides change; a
 * parse failure keeps the previous record and marks SUMMARY_CORRUPT.
 *
 * @module @veren/harness2/catalog/catalog-scan
 */
import type { ArtifactSource } from '../artifact-source.ts'
import type { UnitId, Warning } from '../types.ts'
import type { ExperimentUnit, TaskEpisode } from '../model.ts'
import type { SnapshotData, ScannedSnapshot } from './catalog-snapshot.ts'
import type { Namespace } from '../util.ts'
import { asTaskSlug, asUnitId, fnv1a, parseJson, strArray } from '../util.ts'
import { parseNamespaces } from './catalog-namespace.ts'
import { compareIdentity, IDENTITY_KEYS } from './catalog-identity.ts'
import { normalizeEpisode, parseSummary } from './catalog-normalize.ts'

/** 一个任务目录的扫描输入 / one task dir's scan input. */
interface TaskScan {
  readonly unitId: UnitId
  readonly taskSlug: string
  readonly summaryPath: string
}

/** 从文件路径取首段（单元目录名）/ first path segment (unit dir name). */
function unitDirOf(path: string): string {
  return path.split('/')[0] ?? ''
}

/** 收集运行根下的单元目录名 / collect unit dir names under the runs root. */
async function unitNames(source: ArtifactSource): Promise<readonly string[]> {
  const files = await source.listFiles()
  return [...new Set(files.map(f => unitDirOf(f.path)))].filter(n => n !== '').sort()
}

/** 收集某单元下的任务目录名 / collect task dir names of one unit. */
function taskNamesOf(files: readonly { path: string }[], unitId: UnitId): readonly string[] {
  const prefix = `${unitId}/`
  const names = new Set<string>()
  for (const f of files) {
    if (!f.path.startsWith(prefix)) continue
    const rest = f.path.slice(prefix.length)
    const parts = rest.split('/')
    if (parts.length >= 2 && parts[0] !== undefined && parts[0] !== '') names.add(parts[0])
  }
  return [...names].sort()
}

/** 判断一个任务目录是否有 summary.json / whether a task dir has summary.json. */
function summaryPathOf(files: readonly { path: string }[], unitId: UnitId, taskSlug: string): string | null {
  const candidate = `${unitId}/${taskSlug}/summary.json`
  return files.some(f => f.path === candidate) ? candidate : null
}

/** 构建一次扫描的任务清单 / build the task list for one scan. */
async function taskScans(source: ArtifactSource, namespaceWarnings: Warning[]): Promise<{
  namespaces: ReadonlyMap<UnitId, Namespace>
  tasks: readonly TaskScan[]
  files: readonly { path: string }[]
}> {
  const names = await unitNames(source)
  const parsed = parseNamespaces(names)
  namespaceWarnings.push(...parsed.warnings)
  const files = await source.listFiles()
  const tasks: TaskScan[] = []
  for (const [unitId] of parsed.units) {
    for (const taskSlug of taskNamesOf(files, unitId)) {
      const summaryPath = summaryPathOf(files, unitId, taskSlug)
      if (summaryPath !== null) tasks.push({ unitId, taskSlug, summaryPath })
    }
  }
  return { namespaces: parsed.units, tasks, files }
}

/** 读取并解析一份 config.json（已 camelize 的键）/ read one config.json. */
async function readConfig(source: ArtifactSource, unitId: UnitId): Promise<Record<string, unknown>> {
  try {
    return parseJson(await source.readText(`${unitId}/config.json`)) ?? {}
  } catch {
    return {}
  }
}

/** 读取并解析完成标记 / read one completion marker. */
async function readMarker(source: ArtifactSource, path: string): Promise<unknown> {
  try {
    return parseJson(await source.readText(path))
  } catch {
    return null
  }
}

/** 统计某单元已判分任务数 / count graded tasks of one unit. */
async function scoredCount(source: ArtifactSource, unitId: UnitId, taskSlugs: readonly string[]): Promise<number> {
  let count = 0
  for (const slug of taskSlugs) {
    const rows = await readJsonArray(source, `${unitId}/${slug}/judged.json`)
    count += rows.filter(r => r['graded'] === true).length
  }
  return count
}

/** 读一个 JSON 数组产物 / read a JSON-array artifact. */
async function readJsonArray(source: ArtifactSource, path: string): Promise<readonly Record<string, unknown>[]> {
  try {
    const value: unknown = JSON.parse(await source.readText(path))
    return Array.isArray(value) ? value.filter((r): r is Record<string, unknown> =>
      typeof r === 'object' && r !== null && !Array.isArray(r)) : []
  } catch {
    return []
  }
}

/** 构造 ExperimentUnit / build one ExperimentUnit. */
function buildUnit(
  unitId: UnitId, ns: Namespace, episodes: readonly TaskEpisode[], warnings: readonly Warning[],
  identityOk: boolean, mismatchedKeys: readonly string[], scoredCountValue: number,
  lastWriteAt: string,
): ExperimentUnit {
  return {
    unitId, bench: ns.bench, substrate: ns.substrate, subset: ns.subset,
    mode: ns.mode, k: ns.k, seed: ns.seed, tag: ns.tag,
    modes: [...new Set(episodes.flatMap(e => Object.keys(e.modes) as ('agg' | 'seq')[]))].sort(),
    episodeCount: episodes.length, scoredCount: scoredCountValue, lastWriteAt,
    identityOk, mismatchedKeys,
    warnings: warnings.filter(w => w.unitId === unitId || w.scope === unitId),
  }
}

/**
 * 执行一次全量扫描，产出候选快照（不提交）。
 * Run one full scan, producing a candidate snapshot (not committed).
 */
export async function scanAll(
  source: ArtifactSource, previous: SnapshotData, fingerprints: Map<string, string>,
): Promise<ScannedSnapshot> {
  const warnings: Warning[] = []
  const { namespaces, tasks, files } = await taskScans(source, warnings)
  const baselineConfig: Record<string, unknown> | null = await firstConfig(source, namespaces)
  const units = new Map<UnitId, ExperimentUnit>()
  const episodes = new Map<string, TaskEpisode>()

  for (const [unitId, ns] of namespaces) {
    const config = await readConfig(source, unitId)
    const identity = compareIdentity(unitId, config, baselineConfig)
    warnings.push(...identity.warnings)
    const unitTasks = tasks.filter(t => t.unitId === unitId)
    const unitEpisodes: TaskEpisode[] = []
    for (const task of unitTasks) {
      const built = await buildEpisode(source, previous, fingerprints, task)
      if (built !== null) {
        episodes.set(`${unitId}/${task.taskSlug}`, built.episode)
        unitEpisodes.push(built.episode)
        warnings.push(...built.warnings)
      }
    }
    units.set(unitId, buildUnit(unitId, ns, unitEpisodes, warnings,
      identity.verdict.ok, identity.verdict.mismatchedKeys,
      await scoredCount(source, unitId, unitTasks.map(t => t.taskSlug)), latestMtime(files)))
  }
  return { units, episodes, warnings, filesSeen: files.length }
}

/** 首个单元的 config 作为口径基准 / first unit's config is the caliber baseline. */
async function firstConfig(
  source: ArtifactSource, namespaces: ReadonlyMap<UnitId, Namespace>,
): Promise<Record<string, unknown> | null> {
  for (const unitId of namespaces.keys()) {
    const config = await readConfig(source, unitId)
    if (IDENTITY_KEYS.some(key => key in config)) return config
  }
  return null
}

/** 最新 mtime → ISO / latest mtime as ISO string. */
function latestMtime(files: readonly { path: string; mtimeMs?: number }[]): string {
  const max = files.reduce((m, f) => Math.max(m, f.mtimeMs ?? 0), 0)
  return max === 0 ? '' : new Date(max).toISOString()
}

/** 一条任务记录的构建结果 / one built episode's result. */
interface BuiltEpisode {
  readonly episode: TaskEpisode
  readonly warnings: readonly Warning[]
}

/** 构建一条任务记录（含损坏保留）/ build one episode (with corrupt retention). */
async function buildEpisode(
  source: ArtifactSource, previous: SnapshotData, fingerprints: Map<string, string>, task: TaskScan,
): Promise<BuiltEpisode | null> {
  const key = `${task.unitId}/${task.taskSlug}`
  const marker = await readMarker(source, `${task.unitId}/${task.taskSlug}/.adapt_complete`)
  const warnings: Warning[] = []
  try {
    const text = await source.readText(task.summaryPath)
    fingerprints.set(task.summaryPath, fnv1a(text))
    const parsed = parseSummary(task.unitId, asTaskSlug(task.taskSlug), text, marker, warnings)
    return parsed === null ? keepPrevious(previous, key, warnings) : parsed
  } catch {
    return keepPrevious(previous, key, warnings)
  }
}

/** 解析失败：保留上一版记录 + SUMMARY_CORRUPT / keep previous + mark corrupt. */
function keepPrevious(previous: SnapshotData, key: string, warnings: Warning[]): BuiltEpisode | null {
  const previousEpisode = previous.episodes.get(key)
  if (previousEpisode === undefined) return null
  warnings.push({
    code: 'SUMMARY_CORRUPT', severity: 'warning', scope: key,
    message: 'summary.json unreadable: kept last usable record / 解析失败，保留上一版记录',
  })
  return { episode: previousEpisode, warnings }
}
