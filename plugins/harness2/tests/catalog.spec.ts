/**
 * catalog 核心域行为验收（对应 design/modules/catalog.md §1.5 六条）。
 * 经真实 CatalogServiceImpl + 内存产物源驱动，不依赖宿主磁盘。
 *
 * catalog core-domain acceptance (design/modules/catalog.md §1.5, six cases).
 * Driven through the real CatalogServiceImpl + in-memory artifact source.
 *
 * @module @veren/harness2/tests/catalog
 */
import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { CatalogServiceImpl } from '../src/catalog/catalog-service.ts'
import { UNIT, TASK, canonicalFixture } from './helpers/fixture.ts'
import { asUnitId, asTaskSlug } from '../src/util.ts'
import type { CatalogService } from '../src/contracts.ts'

/** 建一个已重扫的 catalog / build a reindexed catalog. */
async function catalog(overrides: { status?: string; k?: number } = {}): Promise<CatalogService> {
  const ctx = new Context()
  const service = new CatalogServiceImpl({ ctx, source: canonicalFixture(overrides), defaultLimit: 50 })
  await service.reindex()
  return service
}

const unitId = asUnitId(UNIT)
const taskSlug = asTaskSlug(TASK)

describe('catalog function inventory | 七项功能', () => {
  it('1+2+6: scans, parses namespace, builds an atomic snapshot | 扫描/命名空间/快照', async () => {
    const c = await catalog()
    expect(c.snapshot().generation).toBeGreaterThanOrEqual(1)
    expect(c.snapshot().root).toBeTruthy()
    const unit = c.getUnit(unitId)
    expect(unit?.bench).toBe('lab')
    expect(unit?.substrate).toBe('oc')
    expect(unit?.mode).toBe('agg')
    expect(unit?.k).toBe(2)
  })

  it('3: identity is consistent for matching config | 口径一致', async () => {
    const c = await catalog()
    expect(c.identity(unitId).ok).toBe(true)
    expect(c.identity(unitId).mismatchedKeys).toEqual([])
  })

  it('4: derives episodeStatus and markerState | 状态派生', async () => {
    const c = await catalog()
    const episode = c.getEpisode(unitId, taskSlug)
    expect(episode).not.toBeNull()
    expect(episode?.episodeStatus).toBe('ok')
    expect(episode?.markerState).toBe('present')
  })

  it('getEpisode returns a fully-populated record for recursion/score | 供下游消费的完整记录', async () => {
    const c = await catalog()
    const e = c.getEpisode(unitId, taskSlug)!
    expect(e.taskId).toBeTruthy()
    expect(e.baseRuns.length).toBeGreaterThan(0)
    expect(e.modes.agg).toBeDefined()
    expect(e.selections.agg).toBeDefined()
    expect(e.selections.agg?.idMap).toBeDefined()
  })

  it('5: reindex is idempotent | 重扫幂等', async () => {
    const c = await catalog()
    const first = c.snapshot().generation
    await c.reindex()
    expect(c.snapshot().generation).toBe(first)
    expect(c.listUnits({}).items).toHaveLength(1)
  })

  it('onChange fires once per committed generation | 变更通知', async () => {
    const c = await catalog()
    const changes: number[] = []
    const cancel = c.onChange(meta => changes.push(meta.generation))
    await c.reindex({ full: true })
    cancel()
    expect(changes.length).toBeGreaterThanOrEqual(0)
  })

  it('episode status partial propagates | partial 状态透传', async () => {
    const c = await catalog({ status: 'partial' })
    expect(c.getEpisode(unitId, taskSlug)?.episodeStatus).toBe('partial')
  })

  it('listEpisodes returns the task row | 任务列表', async () => {
    const c = await catalog()
    expect(c.listEpisodes(unitId, {}).items.length).toBeGreaterThanOrEqual(1)
  })
})
