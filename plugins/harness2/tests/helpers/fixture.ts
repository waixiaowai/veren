/**
 * 规范测试夹具：在内存产物源里搭一个可运行的 Harness² 运行根。
 * Canonical test fixture: builds one coherent Harness² runs root in memory.
 *
 * 这是三个核心域共享的「产物布局契约」——catalog 解析它、recursion 读它的
 * context/pool/harnesses 目录、score 读它的 judged.json。所有域与 spec 都以
 * 这里的路径与字段名对齐，避免各写一套影子布局。
 * This is the shared artifact-layout contract: catalog parses it, recursion
 * reads its context/pool/harnesses dirs, score reads its judged.json. Every
 * domain and spec aligns on these paths/field names — no shadow layouts.
 *
 * 字段用产物原生 snake_case（snake→camel 只在 catalog 一处发生）。
 * Fields use the artifacts' native snake_case (the snake→camel conversion
 * happens only in catalog).
 *
 * @module @veren/harness2/tests/helpers/fixture
 */
import { memorySource } from './memory-source.ts'
import type { MemoryArtifactSource } from './memory-source.ts'

/** 命名空间串（= unitId）/ namespace string (= unitId). */
export const UNIT = 'lab-oc-agg2'
/** 任务目录段 / task dir segment. */
export const TASK = 'antitrust-competition__merger-review'
/** 任务标识 / task id. */
export const TASK_ID = 'antitrust-competition/merger-review'

/** 阶段记录 / one stage record (snake_case, as written by the CLI). */
function stage(label: string, dim: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    label, dim, fell_back: false, kept_base: false, execution_failed: false,
    attempts: 1, usd: 0.5, cached: false, notes: '', error: '', ...extra,
  }
}

/** 一个最小但自洽的 agg 命名空间记录 / one minimal, self-consistent agg namespace. */
export function canonicalFixture(overrides: { status?: string; k?: number } = {}): MemoryArtifactSource {
  const k = overrides.k ?? 2
  const status = overrides.status ?? 'ok'
  const source = memorySource()

  // 单元级口径身份 / unit-level caliber identity (data 1.14)
  source.putJson(`${UNIT}/config.json`, {
    methodVersion: 2, executor: 'oc', improver: 'gpt-x', judge: 'gpt-j',
    project: 'harness2', location: 'local', split: 'test', seed: 7,
    benchmark: 'lab', substrate: 'oc', k, modes: ['agg', 'seq'],
  })

  // 任务摘要（只写在 agg 命名空间，seq 记录放在 modes.seq / selections.seq）
  source.putJson(`${UNIT}/${TASK}/summary.json`, {
    task_id: TASK_ID, domain: 'antitrust-competition', k, seed: 7,
    status, inputs: 'a1b2c3d4e5f6a7b8',
    base: [
      { label: 'base1', run_id: `${UNIT}/${TASK_ID}/base1`, run_dir: `/runs/${UNIT}/${TASK}` },
      { label: 'base2', run_id: `${UNIT}/${TASK_ID}/base2`, run_dir: `/runs/${UNIT}/${TASK}` },
    ],
    modes: {
      agg: {
        mode: 'agg', finals: ['agg1', 'agg2'], ok: true, fell_back: [], kept_base: [],
        similarity: { n: 4, n_distinct: 3, mean_line_jaccard: 0.42 },
        ledger: { R: 4 * k, expected_R: 4 * k, P: 3 * k, expected_P: 3 * k,
          session_attempts: 3 * k, usd: 2.0, rollout_usd: 1.0, session_usd: 1.0,
          rollouts: [], sessions: [] },
        stages: [stage('inv1', 'INV'), stage('dom1', 'DOM'), stage('agg1', 'AGG')],
        errors: [],
      },
    },
    selections: {
      agg: {
        chosen_label: 'agg1', chosen_run_id: `${UNIT}/${TASK_ID}/agg1`,
        chosen_run_dir: `/runs/${UNIT}/${TASK}`, chosen_is_base: false,
        chosen_tree_is_base: false, harness_fingerprint: '6f1c0a9d3b7e4c52',
        why: 'best deliverable', id_map: { A: 'inv1', B: 'dom1', C: 'agg1' },
        dropped: [], n_candidates: 3, ok: true, fallback: false, trivial: false,
        evidence: 'deliverable',
        experience: { cue: 'merger', lesson: 'combine both', evidence: 'probe', confidence: 'high' },
        selected_at: '2026-11-06T01:02:03Z', usd: 0.4, error: '',
      },
    },
    errors: [],
  })

  // 完成标记 / completion marker (data 1.12)
  source.putJson(`${UNIT}/${TASK}/.adapt_complete`, {
    version: 1, runId: `${UNIT}/${TASK_ID}/agg1`, at: 1730851323.0,
    harness: '6f1c0a9d3b7e4c52', inputs: 'a1b2c3d4e5f6a7b8',
  })

  // 判分记录（agg 一行已判分、一行未判分）/ judged rows: one graded, one ungraded
  source.putJson(`${UNIT}/${TASK}/judged.json`, [
    { task_id: TASK_ID, mode: 'agg', k, label: 'agg1', run_id: `${UNIT}/${TASK_ID}/agg1`,
      chosen_is_base: false, selected_at: '2026-11-06T01:02:03Z', n_passed: 3, n_criteria: 4,
      all_pass: false, raw: { metric: 'weighted' }, frac: 0.75, graded: true, error: '' },
    { task_id: `${TASK_ID}__ungraded`, mode: 'agg', k, label: 'agg2', run_id: `${UNIT}/${TASK_ID}/agg2`,
      chosen_is_base: false, selected_at: '2026-11-06T01:02:03Z', n_passed: null, n_criteria: null,
      all_pass: false, raw: { metric: 'weighted' }, frac: null, graded: false, error: 'judge failed' },
  ])

  // 参考执行判分（基线分，另一次测量）/ reference judged rows (a separate measurement)
  source.putJson(`${UNIT}/${TASK}/base_judged.json`, [
    { task_id: TASK_ID, mode: 'base', k, label: 'base1', run_id: `${UNIT}/${TASK_ID}/base1`,
      chosen_is_base: true, selected_at: null, n_passed: 2, n_criteria: 4,
      all_pass: false, raw: { metric: 'weighted' }, frac: 0.5, graded: true, error: '' },
  ])

  // 证据池与组件树目录（recursion 读）/ evidence pool + harness tree dirs
  source.put(`${UNIT}/${TASK}/context/agg1/pool/agg1/.keep`, '')
  source.put(`${UNIT}/${TASK}/context/agg1/decisions/agg1.md`, 'chose agg1')
  source.put(`${UNIT}/${TASK}/harnesses/agg1/always-on.md`, '# harness')
  return source
}
