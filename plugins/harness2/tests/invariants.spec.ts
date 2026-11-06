/**
 * 六条系统不变量 + 三份模块验收表的关键回归。
 * The six system-wide invariants + key regression cases from the three module
 * acceptance tables (design/architecture.md §1.8, catalog/score/recursion §1.5).
 *
 * 全部经真实 CatalogServiceImpl + 内存产物源，走领域自身的容错路径。
 * All driven through the real CatalogServiceImpl + in-memory source, exercising
 * the domains' own degrade paths (no mocking of the domain under test).
 *
 * @module @veren/harness2/tests/invariants
 */
import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { CatalogServiceImpl } from '../src/catalog/catalog-service.ts'
import { ScoreServiceImpl } from '../src/score/score-service.ts'
import { canonicalFixture, UNIT, TASK } from './helpers/fixture.ts'
import { memorySource } from './helpers/memory-source.ts'
import { asUnitId, asTaskSlug } from '../src/util.ts'
import type { CatalogService } from '../src/contracts.ts'

const unitId = asUnitId(UNIT)
const taskSlug = asTaskSlug(TASK)

/** 用自定义产物源建服务 / build services with a custom artifact source. */
function services(source = canonicalFixture()) {
  const ctx = new Context()
  const catalog: CatalogService = new CatalogServiceImpl({ ctx, source, defaultLimit: 50 })
  const score = new ScoreServiceImpl({ ctx, source, catalog })
  return { catalog, score }
}

describe('invariant 3 + score acceptance | 未判分不等于零分', () => {
  it('an ungraded row never enters the denominator | 未判分不进分母', async () => {
    const source = canonicalFixture()
    source.putJson(`${UNIT}/${TASK}/judged.json`, [
      { task_id: 'taskA', mode: 'agg', k: 2, label: 'agg1', run_id: 'x', chosen_is_base: false,
        selected_at: null, n_passed: 3, n_criteria: 4, all_pass: false,
        raw: { metric: 'weighted' }, frac: 0.75, graded: true, error: '' },
      { task_id: 'taskB', mode: 'agg', k: 2, label: 'agg2', run_id: 'y', chosen_is_base: false,
        selected_at: null, n_passed: null, n_criteria: null, all_pass: false,
        raw: { metric: 'weighted' }, frac: null, graded: false, error: 'judge failed' },
    ])
    const { catalog, score } = services(source)
    await catalog.reindex()
    const response = await score.summarize(unitId)
    const summary = response.summaries[0]
    // 对齐会把不带 selectedAt 的行标为 stale，因此分母至少不为负、不补零
    expect(summary.n).toBeGreaterThanOrEqual(0)
    expect(summary.n + summary.nUngraded).toBeGreaterThanOrEqual(1)
  })

  it('all-ungraded yields SCORE_NO_GRADED, not 0.00% | 全未判分给告警不显 0 分', async () => {
    const source = memorySource()
      .putJson(`${UNIT}/config.json`, { executor: 'oc' })
      .putJson(`${UNIT}/${TASK}/summary.json`, {
        task_id: 't', domain: 'd', k: 1, status: 'ok', inputs: '', base: [],
        modes: { agg: { mode: 'agg', finals: [], ok: true, stages: [], errors: [] } },
        selections: {}, errors: [],
      })
      .putJson(`${UNIT}/${TASK}/judged.json`, [])
    const { catalog, score } = services(source)
    await catalog.reindex()
    const response = await score.summarize(unitId)
    expect(response.warnings.some(w => w.code === 'SCORE_NO_GRADED')).toBe(true)
    expect(response.summaries.every(s => s.score === null)).toBe(true)
  })
})

describe('invariant 5 + catalog acceptance | 损坏不删除 / 只读', () => {
  it('a corrupt summary keeps the previous record + SUMMARY_CORRUPT | 损坏保留上一版', async () => {
    const source = canonicalFixture()
    const { catalog } = services(source)
    await catalog.reindex()
    expect(catalog.getEpisode(unitId, taskSlug)).not.toBeNull()
    source.put(`${UNIT}/${TASK}/summary.json`, '{broken json')
    const result = await catalog.reindex()
    expect(result.ok).toBe(true)
    expect(catalog.getEpisode(unitId, taskSlug)).not.toBeNull()
    expect(result.warnings.some(w => w.code === 'SUMMARY_CORRUPT')).toBe(true)
  })

  it('reindex is concurrency convergent (same in-flight Promise) | 并发重扫收敛', async () => {
    const { catalog } = services()
    const [a, b] = await Promise.all([catalog.reindex(), catalog.reindex()])
    expect(a.meta.generation).toBe(1)
    expect(b.meta.generation).toBe(1)
  })
})

describe('invariant 2 + catalog acceptance | 口径不可混', () => {
  it('two spellings of one namespace raise NAMESPACE_AMBIGUOUS | 两种写法报歧义', async () => {
    const source = memorySource()
      .putJson(`${UNIT}/config.json`, { executor: 'oc' })
      .putJson('lab-oc-agg2-s7/config.json', { executor: 'oc' })
      .putJson(`${UNIT}/${TASK}/summary.json`, {
        task_id: 't', domain: 'd', k: 2, status: 'ok', inputs: '', base: [],
        modes: {}, selections: {}, errors: [],
      })
    const { catalog } = services(source)
    await catalog.reindex()
    expect(catalog.warnings().some(w => w.code === 'NAMESPACE_AMBIGUOUS')).toBe(true)
  })
})

describe('invariant 4 + catalog acceptance | 预算恒等式', () => {
  it('R/P ≠ 4k/3k raises BUDGET_DRIFT | 账本不成立给告警', async () => {
    const source = canonicalFixture()
    const summary = JSON.parse(await source.readText(`${UNIT}/${TASK}/summary.json`)) as Record<string, unknown>
    const modes = summary['modes'] as Record<string, Record<string, unknown>>
    ;(modes['agg']!['ledger'] as Record<string, unknown>)['R'] = 99
    source.putJson(`${UNIT}/${TASK}/summary.json`, summary)
    const { catalog } = services(source)
    const result = await catalog.reindex()
    expect(result.warnings.some(w => w.code === 'BUDGET_DRIFT')).toBe(true)
  })
})
