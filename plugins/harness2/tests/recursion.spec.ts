/**
 * recursion 核心域行为验收（对应 design/modules/recursion.md §1.5 六条）。
 * recursion core-domain acceptance (design/modules/recursion.md §1.5, six cases).
 *
 * @module @veren/harness2/tests/recursion
 */
import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { CatalogServiceImpl } from '../src/catalog/catalog-service.ts'
import { RecursionServiceImpl } from '../src/recursion/recursion-service.ts'
import { UNIT, TASK, canonicalFixture } from './helpers/fixture.ts'
import { asUnitId, asTaskSlug, asStageLabel } from '../src/util.ts'
import type { RecursionService } from '../src/contracts.ts'

/** 建一个已重扫的 catalog 与 recursion / build a reindexed catalog + recursion. */
async function recursion(): Promise<RecursionService> {
  const ctx = new Context()
  const source = canonicalFixture()
  const cat = new CatalogServiceImpl({ ctx, source, defaultLimit: 50 })
  await cat.reindex()
  return new RecursionServiceImpl({ ctx, source, catalog: cat })
}

const unitId = asUnitId(UNIT)
const taskSlug = asTaskSlug(TASK)

describe('recursion function inventory | 六项功能', () => {
  it('1: builds stage nodes with dim/outcome | 阶段节点', async () => {
    const r = await recursion()
    const projection = await r.project(unitId, taskSlug, 'agg')
    expect(projection.nodes.length).toBeGreaterThan(0)
    const agg1 = projection.nodes.find(n => n.label === 'agg1')
    expect(agg1?.dim).toBe('AGG')
    expect(agg1?.outcome).toBe('final')
  })

  it('2: rebuilds lineage edges from evidence | 血缘重建', async () => {
    const r = await recursion()
    const projection = await r.project(unitId, taskSlug, 'agg')
    expect(Array.isArray(projection.edges)).toBe(true)
    for (const edge of projection.edges) {
      expect(['inherits', 'combines', 'probe']).toContain(edge.kind)
      expect(['label-convention', 'finals', 'pool-directory']).toContain(edge.evidence)
    }
  })

  it('3+6: evidence refs and unavailable fields carry reason codes | 证据对照与不可用清单', async () => {
    const r = await recursion()
    const projection = await r.project(unitId, taskSlug, 'agg')
    for (const item of projection.unavailable) {
      expect(['EVIDENCE_UNAVAILABLE', 'CANDIDATE_UNRESOLVED', 'RECURSION_INCOMPLETE']).toContain(item.code)
      expect(item.reason.length).toBeGreaterThan(0)
    }
  })

  it('4: adoption attribution uses id_map | 采纳归属', async () => {
    const r = await recursion()
    const projection = await r.project(unitId, taskSlug, 'agg')
    expect(projection.adopted.label).toBe('agg1')
    expect(projection.adopted.idMap).toBeDefined()
  })

  it('5: reflection links experience | 反思关联', async () => {
    const r = await recursion()
    const projection = await r.project(unitId, taskSlug, 'agg')
    expect(projection.experience).not.toBeNull()
  })

  it('idempotent: same nodes/edges on repeated project | 重建幂等', async () => {
    const r = await recursion()
    const a = await r.project(unitId, taskSlug, 'agg')
    const b = await r.project(unitId, taskSlug, 'agg')
    expect(a.nodes.map(n => n.label)).toEqual(b.nodes.map(n => n.label))
    expect(a.edges).toEqual(b.edges)
  })

  it('node() returns the stage or null | 单阶段查询', async () => {
    const r = await recursion()
    expect(await r.node(unitId, taskSlug, asStageLabel('agg1'))).not.toBeNull()
    expect(await r.node(unitId, taskSlug, asStageLabel('missing'))).toBeNull()
  })
})
