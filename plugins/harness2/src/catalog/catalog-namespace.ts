/**
 * catalog 命名空间解析（功能清单 2）。
 * 从目录名解析 bench/substrate/subset/mode/k/seed/tag；mode 只接受磁盘 token
 * agg/seq；同一组维度出现两种写法时报 NAMESPACE_AMBIGUOUS，绝不静默合并。
 *
 * catalog namespace parsing (Function Inventory 2). Parses the six caliber
 * dims from a dir name; mode accepts only on-disk tokens agg/seq; two spellings
 * of the same dims raise NAMESPACE_AMBIGUOUS, never a silent merge.
 *
 * @module @veren/harness2/catalog/catalog-namespace
 */
import type { Namespace } from '../util.ts'
import { parseNamespace } from '../util.ts'
import type { UnitId, Warning } from '../types.ts'
import { asUnitId } from '../util.ts'

/** 一组维度的规范键（不含 seed/tag 写法差异）/ canonical key of one dim set. */
function canonicalKey(ns: Namespace): string {
  return `${ns.bench}/${ns.substrate}/${ns.mode}/${ns.k}`
}

/**
 * 目录名 → 命名空间；收集歧义告警。
 * Dir names → namespaces; ambiguity warnings are collected, not merged.
 */
export function parseNamespaces(dirNames: readonly string[]): {
  units: ReadonlyMap<UnitId, Namespace>
  warnings: Warning[]
} {
  const units = new Map<UnitId, Namespace>()
  const byCanonical = new Map<string, string[]>()
  const warnings: Warning[] = []
  for (const name of dirNames) {
    const ns = parseNamespace(name)
    if (ns === null) continue
    units.set(asUnitId(name), ns)
    const key = canonicalKey(ns)
    byCanonical.set(key, [...(byCanonical.get(key) ?? []), name])
  }
  for (const [key, names] of byCanonical) {
    if (names.length > 1) {
      warnings.push({
        code: 'NAMESPACE_AMBIGUOUS', severity: 'warning', scope: key,
        message: `two spellings of one namespace / 同一命名空间两种写法: ${names.join(', ')}`,
      })
    }
  }
  return { units, warnings }
}
