/**
 * 端到端组合验收：真实 Loader + 真实磁盘运行根 + 三个核心域联动。
 * End-to-end composition: real Loader + real disk runs root + all three domains.
 *
 * 与 composition.spec.ts 的区别：这里把规范夹具写进一个临时目录，用真实的
 * DiskArtifactSource 扫描，并按「catalog → recursion → score」的依赖顺序
 * 消费三个服务；同时核对 emit 事件与卸载逆序清理（HMR 安全）。
 * Unlike composition.spec.ts, this writes the canonical fixture into a temp
 * dir, scans it with the real DiskArtifactSource, consumes the three services
 * in dependency order, and checks emitted events + reverse teardown.
 *
 * @module @veren/harness2/tests/e2e-composition
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { Fiber } from '@deepseek-ai/cordis'
import { name, inject, provide, apply, Config } from '../src/index.ts'
import { CatalogToken, RecursionToken, ScoreToken } from '../src/contracts.ts'
import { UNIT, TASK, TASK_ID } from './helpers/fixture.ts'
import { asUnitId, asTaskSlug, asStageLabel } from '../src/util.ts'
import type { RecursionProjection } from '../src/model.ts'

const Harness2 = { name, inject: [...inject], provide: [...provide], apply, Config }
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** 把一份对象写成磁盘上的 JSON / write one object as on-disk JSON. */
function put(root: string, relPath: string, value: unknown): void {
  const full = join(root, ...relPath.split('/'))
  mkdirSync(join(full, '..'), { recursive: true })
  writeFileSync(full, JSON.stringify(value), 'utf8')
}

/** 在临时目录里搭一个真实运行根 / build a real runs root in a temp dir. */
function diskFixture(): string {
  const root = mkdtempSync(join(tmpdir(), 'harness2-e2e-'))
  roots.push(root)
  const taskDir = `${UNIT}/${TASK}`
  put(root, `${UNIT}/config.json`, {
    methodVersion: 2, executor: 'oc', improver: 'gpt-x', judge: 'gpt-j',
    project: 'harness2', location: 'local', split: 'test', seed: 7,
  })
  put(root, `${taskDir}/summary.json`, {
    task_id: TASK_ID, domain: 'antitrust-competition', k: 2, seed: 7, status: 'ok',
    inputs: 'a1b2c3d4e5f6a7b8',
    base: [{ label: 'base1', run_id: `${UNIT}/${TASK_ID}/base1`, run_dir: '/runs' }],
    modes: { agg: {
      mode: 'agg', finals: ['agg1'], ok: true, fell_back: [], kept_base: [],
      similarity: { n: 2, n_distinct: 2, mean_line_jaccard: 0.5 },
      ledger: { R: 8, expected_R: 8, P: 6, expected_P: 6, session_attempts: 6,
        usd: 2.0, rollout_usd: 1.0, session_usd: 1.0, rollouts: [], sessions: [] },
      stages: [
        { label: 'inv1', dim: 'INV', fell_back: false, kept_base: false, execution_failed: false,
          attempts: 1, usd: 0.5, cached: false, notes: '', error: '' },
        { label: 'agg1', dim: 'AGG', fell_back: false, kept_base: false, execution_failed: false,
          attempts: 1, usd: 0.5, cached: false, notes: '', error: '' },
      ],
      errors: [],
    } },
    selections: { agg: {
      chosen_label: 'agg1', chosen_run_id: `${UNIT}/${TASK_ID}/agg1`, chosen_run_dir: '/runs',
      chosen_is_base: false, chosen_tree_is_base: false, harness_fingerprint: '6f1c0a9d3b7e4c52',
      why: 'best', id_map: { A: 'inv1', B: 'agg1' }, dropped: [], n_candidates: 2,
      ok: true, fallback: false, trivial: false, evidence: 'deliverable',
      experience: { cue: 'merger', lesson: 'combine', evidence: 'probe', confidence: 'high' },
      selected_at: '2026-11-06T01:02:03Z', usd: 0.4, error: '',
    } },
    errors: [],
  })
  put(root, `${taskDir}/.adapt_complete`, {
    version: 1, runId: `${UNIT}/${TASK_ID}/agg1`, at: 1730851323.0,
    harness: '6f1c0a9d3b7e4c52', inputs: 'a1b2c3d4e5f6a7b8',
  })
  put(root, `${taskDir}/judged.json`, [
    { task_id: TASK_ID, mode: 'agg', k: 2, label: 'agg1', run_id: `${UNIT}/${TASK_ID}/agg1`,
      chosen_is_base: false, selected_at: '2026-11-06T01:02:03Z', n_passed: 3, n_criteria: 4,
      all_pass: false, raw: { metric: 'weighted' }, frac: 0.75, graded: true, error: '' },
  ])
  put(root, `${taskDir}/base_judged.json`, [
    { task_id: TASK_ID, mode: 'base', k: 2, label: 'base1', run_id: `${UNIT}/${TASK_ID}/base1`,
      chosen_is_base: true, selected_at: null, n_passed: 2, n_criteria: 4,
      all_pass: false, raw: { metric: 'weighted' }, frac: 0.5, graded: true, error: '' },
  ])
  mkdirSync(join(root, UNIT, TASK, 'context', 'agg1', 'pool', 'agg1'), { recursive: true })
  writeFileSync(join(root, UNIT, TASK, 'context', 'agg1', 'pool', 'agg1', '.keep'), '', 'utf8')
  return root
}

describe('end-to-end core-domain composition | 三域联动', () => {
  it('mounts via real Loader, reindexes, projects, scores, then disposes clean', async () => {
    const root = diskFixture()
    const ctx = new Context()
    const events: string[] = []
    ctx.on('harness2/catalog-changed', () => events.push('catalog'))
    ctx.on('harness2/recursion-projected', () => events.push('recursion'))
    ctx.on('harness2/score-summarized', () => events.push('score'))
    const fiber: Fiber = await ctx.plugin(Harness2, { runsRoot: root, defaultLimit: 50 })

    // catalog：事实入口 / the fact entry
    const catalog = ctx.get(CatalogToken)!
    const result = await catalog.reindex()
    expect(result.ok).toBe(true)
    expect(result.meta.filesSeen).toBeGreaterThan(0)
    const unitId = asUnitId(UNIT)
    const taskSlug = asTaskSlug(TASK)
    const episode = catalog.getEpisode(unitId, taskSlug)
    expect(episode?.episodeStatus).toBe('ok')
    expect(episode?.modes.agg).toBeDefined()

    // recursion：过程重建 / process reconstruction
    const recursion = ctx.get(RecursionToken)!
    const projection: RecursionProjection = await recursion.project(unitId, taskSlug, 'agg')
    expect(projection.nodes.map(n => n.label)).toContain('agg1')
    expect(projection.adopted.label).toBe('agg1')
    expect(await recursion.node(unitId, taskSlug, asStageLabel('agg1'))).not.toBeNull()

    // score：测量聚合 / measurement aggregation
    const score = ctx.get(ScoreToken)!
    const response = await score.summarize(unitId)
    expect(response.summaries.length).toBeGreaterThanOrEqual(1)
    expect(response.identity.ok).toBe(true)
    expect(response.base.note).toContain('two separate measurements')
    const row = await score.row(unitId, taskSlug)
    expect(row.agg?.frac).toBe(0.75)

    // 三个 emit 事件各触发一次 / all three emit events fired
    expect(events).toContain('catalog')
    expect(events).toContain('recursion')
    expect(events).toContain('score')

    // 卸载逆序摘净 / reverse teardown removes every token
    await fiber.dispose()
    expect(ctx.get(CatalogToken)).toBeUndefined()
    expect(ctx.get(RecursionToken)).toBeUndefined()
    expect(ctx.get(ScoreToken)).toBeUndefined()
  })
})
