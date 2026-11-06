/**
 * recursion 服务门面（契约 §1.3 + 流程 §1.4）。
 * 只从 catalog 已归一化的 TaskEpisode 重建过程；依据不足返回部分投影 +
 * unavailable，不抛业务异常、不整页失败；同一快照重复构建结果幂等。
 *
 * recursion service facade (contract §1.3 + flow §1.4). Rebuilds the process
 * only from catalog's normalized TaskEpisode; thin evidence yields a partial
 * projection + unavailable, never a business exception or whole-page failure;
 * the same snapshot reproduces an identical projection (idempotent).
 *
 * @module @veren/harness2/recursion/recursion-service
 */
import type { Context } from '@deepseek-ai/cordis'
import type { Mode, StageLabel, TaskId, TaskSlug, UnitId, Unavailable } from '../types.ts'
import { asTaskId } from '../util.ts'
import type { RecursionNode, RecursionProjection } from '../model.ts'
import type { RecursionService, RecursionDeps } from '../contracts.ts'
import { toNode, stableNodes } from './recursion-nodes.ts'
import { buildEdges } from './recursion-edges.ts'
import { buildEvidence } from './recursion-evidence.ts'
import { buildAdoption, emptyAdoption } from './recursion-adoption.ts'
import { unavailableFields, incompleteReason } from './recursion-unavailable.ts'

/** recursion 服务实现 / the recursion service implementation. */
export class RecursionServiceImpl implements RecursionService {
  private readonly ctx: Context
  private readonly deps: RecursionDeps

  constructor(deps: RecursionDeps) {
    this.ctx = deps.ctx
    this.deps = deps
  }

  /**
   * 构建投影：无模式/选择记录 → 部分投影 + RECURSION_INCOMPLETE。
   * Project: missing mode/selection → partial projection + RECURSION_INCOMPLETE.
   */
  async project(unitId: UnitId, taskSlug: TaskSlug, mode: Mode): Promise<RecursionProjection> {
    const episode = this.deps.catalog.getEpisode(unitId, taskSlug)
    if (episode === null) return this.partial(unitId, asTaskId(taskSlug), mode, 'episode not found / 任务不存在')
    const record = episode.modes[mode]
    const selection = episode.selections[mode]
    if (record === undefined || selection === undefined) {
      return this.partial(unitId, episode.taskId, mode, 'no stage or selection record / 该模式没有阶段或采纳记录', episode.k)
    }
    const nodes = stableNodes(record.stages.map(toNode))
    const edges = await buildEdges(this.edgeInput(unitId, taskSlug, mode, episode.k, nodes, record.finals))
    const evidence = await buildEvidence({ unitId, taskSlug, nodes, source: this.deps.source })
    const adoption = buildAdoption(selection, nodes)
    const unavailable: Unavailable[] = [
      ...edges.unavailable, ...evidence.unavailable, ...adoption.unavailable,
      ...unavailableFields(nodes),
    ]
    const projection: RecursionProjection = {
      unitId, taskId: episode.taskId, mode, k: episode.k, nodes, edges: edges.edges,
      adopted: adoption.adopted, evidence: evidence.evidence, similarity: record.similarity,
      experience: adoption.experience, unavailable,
    }
    this.ctx.emit('harness2/recursion-projected', {
      unitId, taskSlug, mode, nodeCount: nodes.length,
    })
    return projection
  }

  /** 单阶段详情；不存在返回 null / one node; null when missing. */
  async node(unitId: UnitId, taskSlug: TaskSlug, label: StageLabel): Promise<RecursionNode | null> {
    const episode = this.deps.catalog.getEpisode(unitId, taskSlug)
    if (episode === null) return null
    const stage = Object.values(episode.modes)
      .flatMap(record => record?.stages ?? [])
      .find(s => s.label === label)
    return stage === undefined ? null : toNode(stage)
  }

  /** 空/部分投影 / an empty or partial projection. */
  private partial(unitId: UnitId, taskId: TaskId, mode: Mode, reason: string, k = 0): RecursionProjection {
    return {
      unitId, taskId, mode, k, nodes: [], edges: [], adopted: emptyAdoption(),
      evidence: [], similarity: null, experience: null,
      unavailable: [incompleteReason(reason)],
    }
  }

  /** 组装边构建输入 / assemble the edge-building input. */
  private edgeInput(
    unitId: UnitId, taskSlug: TaskSlug, mode: Mode, k: number,
    nodes: readonly RecursionNode[], finals: readonly string[],
  ) {
    return { unitId, taskSlug, mode, k, nodes, finals, source: this.deps.source }
  }
}
