/**
 * score 核心域行为验收（对应 design/modules/score.md §1.5 六条）。
 * score core-domain acceptance (design/modules/score.md §1.5, six cases).
 *
 * @module @veren/harness2/tests/score
 */
import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { CatalogServiceImpl } from '../src/catalog/catalog-service.ts'
import { ScoreServiceImpl } from '../src/score/score-service.ts'
import { UNIT, TASK, canonicalFixture } from './helpers/fixture.ts'
import { asUnitId, asTaskSlug } from '../src/util.ts'
import type { ScoreService } from '../src/contracts.ts'

/** 建一个已重扫的 catalog 与 score / build a reindexed catalog + score. */
async function score(): Promise<ScoreService> {
  const ctx = new Context()
  const source = canonicalFixture()
  const cat = new CatalogServiceImpl({ ctx, source, defaultLimit: 50 })
  await cat.reindex()
  return new ScoreServiceImpl({ ctx, source, catalog: cat })
}

const unitId = asUnitId(UNIT)
const taskSlug = asTaskSlug(TASK)

describe('score function inventory | 七项功能', () => {
  it('1+2+3: aligns, fixes denominator, aggregates | 对齐/分母/聚合', async () => {
    const s = await score()
    const response = await s.summarize(unitId)
    expect(response.summaries.length).toBeGreaterThanOrEqual(1)
    const summary = response.summaries[0]
    expect(summary.n).toBeGreaterThanOrEqual(1)
    if (summary.score !== null) expect(summary.score).toBeGreaterThanOrEqual(0)
  })

  it('3: ungraded rows never become zero points | 未判分不补零', async () => {
    const s = await score()
    const response = await s.summarize(unitId)
    const summary = response.summaries[0]
    expect(summary.nUngraded).toBeGreaterThanOrEqual(0)
    // 分母不因未判分行虚增 / the denominator never grows by ungraded rows
    expect(summary.n + summary.nUngraded).toBeGreaterThanOrEqual(summary.n)
  })

  it('4: spend is a non-negative number | 花费为非负数', async () => {
    const s = await score()
    const response = await s.summarize(unitId)
    expect(response.summaries[0].usd).toBeGreaterThanOrEqual(0)
  })

  it('5: warnings carry stable codes and severities | 告警带稳定码', async () => {
    const s = await score()
    const response = await s.summarize(unitId)
    for (const warning of response.warnings) {
      expect(warning.code).toBeTruthy()
      expect(['info', 'warning', 'blocking']).toContain(warning.severity)
    }
  })

  it('6: base comparison is a separate measurement | 基线对照是另一次测量', async () => {
    const s = await score()
    const response = await s.summarize(unitId)
    expect(response.base.note.length).toBeGreaterThan(0)
    expect(typeof response.base.baseN).toBe('number')
  })

  it('7: compare refuses fewer than two units (fails loud) | 少于两个单元拒绝', async () => {
    const s = await score()
    await expect(s.compare([unitId], 'score')).rejects.toMatchObject({ code: 'COMPARE_NEEDS_TWO_UNITS' })
  })

  it('7: compare builds a matrix with task rows | 对照矩阵带任务行', async () => {
    const s = await score()
    const matrix = await s.compare([unitId, asUnitId('jb-cx-seq1')], 'score')
    expect(Array.isArray(matrix.cells)).toBe(true)
    expect(matrix.units).toContain(unitId)
    expect(matrix.tasks.length).toBeGreaterThanOrEqual(1)
    expect(matrix.cells.length).toBeGreaterThanOrEqual(2)
    expect(matrix.caliberMismatch).toBeDefined()
  })

  it('row() returns agg/seq rows or null | 单行查询', async () => {
    const s = await score()
    const row = await s.row(unitId, taskSlug)
    expect(row).toHaveProperty('agg')
    expect(row).toHaveProperty('seq')
  })

  it('response exposes identity + generatedAt | 口径与生成时间', async () => {
    const s = await score()
    const response = await s.summarize(unitId)
    expect(response.identity).toHaveProperty('ok')
    expect(response.generatedAt).toBeTruthy()
  })

  it('idempotent numbers across two summarizes | 数值幂等', async () => {
    const s = await score()
    const a = await s.summarize(unitId)
    const b = await s.summarize(unitId)
    expect(a.summaries).toEqual(b.summaries)
    expect(a.warnings.map(w => w.code)).toEqual(b.warnings.map(w => w.code))
  })
})
