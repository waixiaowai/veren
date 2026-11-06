/**
 * recursion 血缘重建（功能清单 2）。
 * 血缘来源只限三类可核验依据：阶段标签与 dim、finals、以及
 * `context/<stage>/pool/<label>/` 目录；三者都不支持时标「归属不可用」。
 * agg 并行：inv/dom 经证据池进入各自 agg；seq 串行：c{t-1} 继承为第 t 轮起点。
 *
 * recursion lineage rebuild (Function Inventory 2). Only three verifiable
 * evidence kinds are accepted: label convention + dim, finals, and the
 * `context/<stage>/pool/<label>/` dirs; unsupported links are unavailable.
 *
 * @module @veren/harness2/recursion/recursion-edges
 */
import type { RecursionEdge, RecursionNode } from '../model.ts'
import type { ArtifactSource } from '../artifact-source.ts'
import type { Mode, TaskSlug, UnitId, Unavailable } from '../types.ts'

/** 边构建的输入 / edge-building input. */
export interface EdgeInput {
  readonly unitId: UnitId
  readonly taskSlug: TaskSlug
  readonly mode: Mode
  readonly k: number
  readonly nodes: readonly RecursionNode[]
  readonly finals: readonly string[]
  readonly source: ArtifactSource
}

/** 标签是否存在于节点表 / whether a label exists among the nodes. */
function has(nodes: readonly RecursionNode[], label: string): boolean {
  return nodes.some(n => n.label === label)
}

/** 稳定的边排序（重建幂等）/ stable edge sort (idempotent). */
function stable(edges: RecursionEdge[]): RecursionEdge[] {
  return edges.sort((a, b) =>
    a.from.localeCompare(b.from) || a.to.localeCompare(b.to) || a.kind.localeCompare(b.kind))
}

/** agg 并行分支：base 继承 + 证据池组合边 / agg parallel branch. */
export async function aggEdges(input: EdgeInput): Promise<{
  edges: RecursionEdge[]; unavailable: Unavailable[]
}> {
  const edges: RecursionEdge[] = []
  const unavailable: Unavailable[] = []
  const composeStages = input.nodes.filter(n => n.dim === 'AGG' || n.dim === 'COMPOSE')
  for (const stage of composeStages) {
    const poolPath = `${input.unitId}/${input.taskSlug}/context/${stage.label}/pool`
    const children = await input.source.listDir(poolPath)
    if (children.length === 0) {
      unavailable.push({
        path: poolPath, code: 'EVIDENCE_UNAVAILABLE',
        reason: 'evidence pool dir missing / 证据池目录缺失',
      })
      continue
    }
    for (const child of children) {
      if (!has(input.nodes, child)) continue
      edges.push({ from: child, to: stage.label, kind: 'combines', evidence: 'pool-directory' })
    }
  }
  for (const base of input.nodes.filter(n => n.dim === 'BASE')) {
    for (const candidate of input.nodes.filter(n => n.dim === 'INV' || n.dim === 'DOM')) {
      edges.push({ from: base.label, to: candidate.label, kind: 'inherits', evidence: 'label-convention' })
    }
  }
  return { edges: stable(edges), unavailable }
}

/** seq 串行分支：c{t} 链 + 当轮候选汇入 / seq serial branch. */
export function seqEdges(input: EdgeInput): RecursionEdge[] {
  const edges: RecursionEdge[] = []
  for (let t = 1; t <= input.k; t += 1) {
    const from = t === 1 ? 'base' : `c${t - 1}`
    edges.push({ from, to: `c${t}`, kind: 'inherits', evidence: 'label-convention' })
    for (const cand of [`inv${t}`, `dom${t}`]) {
      if (has(input.nodes, cand)) {
        edges.push({ from: cand, to: `c${t}`, kind: 'combines', evidence: 'label-convention' })
      }
    }
  }
  return stable(edges)
}

/** 按模式派发（闭集收尾，不补猜）/ dispatch by mode (closed set, no guessing). */
export async function buildEdges(input: EdgeInput): Promise<{
  edges: RecursionEdge[]; unavailable: Unavailable[]
}> {
  if (input.mode === 'agg') return aggEdges(input)
  return { edges: seqEdges(input), unavailable: [] }
}
