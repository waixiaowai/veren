/**
 * @veren/harness2 纯函数工具：类型收尾、数值、稳定排序、命名空间解析。
 * 单一职责：全部是无 I/O、无状态的确定性函数，供三个核心域复用。
 *
 * @veren/harness2 pure helpers: exhaustiveness, numeric, stable ordering,
 * namespace parsing. Single responsibility: all are deterministic, I/O-free,
 * stateless functions shared by the three core domains.
 *
 * @module @veren/harness2/util
 */
import type { Bench, Mode, Substrate, Subset } from './types.ts'
import type { UnitId, TaskId, TaskSlug, StageLabel, RunId, HarnessFingerprint } from './types.ts'

/** 闭集 union 收尾（编译期穷尽）/ exhaustiveness guard for closed unions. */
export function assertNever(value: never): never {
  throw new Error(`unexpected value / 非预期值: ${String(value)}`)
}

/** 两位小数（测量口径统一）/ round to two decimals (one measurement caliber). */
export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

/** 均值；空组返回 null（分母为 0 不补零）/ mean; null for an empty group. */
export function mean(values: readonly number[]): number | null {
  if (values.length === 0) return null
  return values.reduce((a, b) => a + b, 0) / values.length
}

/** 稳定字符串比较 / stable string comparator. */
export function byString(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

/** 解析命名空间串：{bench}-{substrate}-{mode}{k}[-s{seed}][-{tag}]。 */
export interface Namespace {
  readonly bench: Bench
  readonly substrate: Substrate
  readonly subset: Subset | null
  readonly mode: Mode
  readonly k: number
  readonly seed: number | null
  readonly tag: string
}

/** 目录名 → 命名空间；不合法返回 null / parse a namespace dir name; null if invalid. */
export function parseNamespace(name: string): Namespace | null {
  const parts = name.split('-')
  if (parts.length < 3) return null
  const bench = parts[0]
  const substrate = parts[1]
  const modeMatch = /^(agg|seq)([1-9]\d*)$/.exec(parts[2] ?? '')
  if (!isBench(bench) || !isSubstrate(substrate) || !modeMatch) return null
  const mode = modeMatch[1] as Mode
  const k = Number(modeMatch[2])
  let seed: number | null = null
  const tagParts: string[] = []
  for (const part of parts.slice(3)) {
    const seedMatch = /^s(-?\d+)$/.exec(part)
    if (seedMatch) seed = Number(seedMatch[1])
    else if (!/^s\d+$/.test(part)) tagParts.push(part)
  }
  return { bench, substrate, subset: bench === 'wb' ? 'office' : null, mode, k, seed, tag: tagParts.join('-') }
}

function isBench(value: string): value is Bench {
  return value === 'jb' || value === 'lab' || value === 'wb'
}
function isSubstrate(value: string): value is Substrate {
  return value === 'oc' || value === 'cx'
}
function isMode(value: string): value is Mode {
  return value === 'agg' || value === 'seq'
}

/** 把闭集 mode 字符串收尾为 Mode（非法抛错）/ narrow a mode string or fail loud. */
export function toMode(value: string): Mode {
  if (!isMode(value)) throw new Error(`unsupported mode / 不支持的模式: ${value}`)
  return value
}

/** 品牌构造器（无运行时开销）/ branded constructors (zero runtime cost). */
export const asUnitId = (v: string): UnitId => v as UnitId
export const asTaskId = (v: string): TaskId => v as TaskId
export const asTaskSlug = (v: string): TaskSlug => v as TaskSlug
export const asStageLabel = (v: string): StageLabel => v as StageLabel
export const asRunId = (v: string): RunId => v as RunId
export const asFingerprint = (v: string): HarnessFingerprint => v as HarnessFingerprint

/** taskId → taskSlug：`/` 折叠为 `__` / fold `/` into `__`. */
export function toTaskSlug(taskId: TaskId): TaskSlug {
  return asTaskSlug(taskId.split('/').join('__'))
}

/** snake_case → camelCase（只在 catalog 一处发生）/ the one snake→camel conversion. */
export function camelize(key: string): string {
  return key.replace(/_([a-zA-Z])/g, (_, c: string) => c.toUpperCase())
}

/** 浅层把对象的 snake_case 键转 camelCase / shallow snake→camel on one object. */
export function camelizeKeys<T>(raw: Readonly<Record<string, unknown>>): T {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(raw)) out[camelize(key)] = value
  return out as T
}

/**
 * 递归把 snake_case 字段名转 camelCase（数组逐项）。
 * 只转换含 `_` 的键：id_map 的匿名键（A/B/C）、modes 的 agg/seq 等映射键
 * 不含下划线，原样保留，避免把「数据键」误当「字段名」改掉。
 *
 * Deep snake→camel for field names. Only keys containing `_` are transformed:
 * data keys such as id_map's anonymous labels (A/B/C) and modes' agg/seq are
 * left untouched, so map keys are never mistaken for field names.
 */
export function deepCamelize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(deepCamelize)
  if (typeof value === 'object' && value !== null) {
    const out: Record<string, unknown> = {}
    for (const [key, nested] of Object.entries(value)) {
      out[key.includes('_') ? camelize(key) : key] = deepCamelize(nested)
    }
    return out
  }
  return value
}

/** 安全取对象字段（结构化读取，避免 any 逃逸）/ safe typed field read. */
export function field(obj: unknown, key: string): unknown {
  if (typeof obj === 'object' && obj !== null) return (obj as Record<string, unknown>)[key]
  return undefined
}

/** 取字符串字段，缺省回落 / read a string field with a fallback. */
export function str(obj: unknown, key: string, fallback = ''): string {
  const value = field(obj, key)
  return typeof value === 'string' ? value : fallback
}

/** 取数字字段，缺省回落 / read a number field with a fallback. */
export function num(obj: unknown, key: string, fallback = 0): number {
  const value = field(obj, key)
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

/** 取布尔字段，缺省回落 / read a boolean field with a fallback. */
export function bool(obj: unknown, key: string, fallback = false): boolean {
  const value = field(obj, key)
  return typeof value === 'boolean' ? value : fallback
}

/** 取字符串数组字段 / read a string-array field. */
export function strArray(obj: unknown, key: string): readonly string[] {
  const value = field(obj, key)
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
}

/** 安全解析 JSON；失败返回 null（由调用方标损坏）/ parse JSON; null on failure. */
export function parseJson(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text)
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      return value as Record<string, unknown>
    }
    return null
  } catch {
    return null
  }
}

/**
 * 阶段结果派生（label + finals + 回退/采纳），catalog 与 recursion 共用一份规则。
 * Shared outcome derivation so catalog and recursion never diverge.
 */
export function deriveStageOutcome(
  label: string, finals: readonly string[], fellBack: boolean, adoptedLabel: string | null,
): 'final' | 'candidate' | 'base' | 'failed' {
  if (/^(agg|c)\d+$/.test(label) && finals.includes(label)) return 'final'
  if (/^(inv|dom)\d+$/.test(label)) return 'candidate'
  if (/^base\d+$/.test(label)) return 'base'
  if (fellBack && label !== adoptedLabel) return 'failed'
  return 'candidate'
}

/** 稳定内容哈希（FNV-1a，用于快照指纹判定）/ stable content hash (FNV-1a). */
export function fnv1a(text: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}
