/**
 * Work tables: an autonomous project, the metric row of one real run, and the
 * delivered work row owned by one identity.
 *
 * 作品表：自主项目、一次真实运行的指标行，以及属于某身份的作品交付行。
 *
 * @module @veren/game-character/entities/work
 */

import { EntitySchema } from '@veren/orm'

/** One autonomous project row. 一行自主项目。 */
export interface ProjectEntity {
  readonly id: string
  readonly owner: string
  readonly title: string
  readonly kind: string
  readonly workspace: string
  readonly acceptance_json: readonly string[]
  readonly status: string
  readonly create_time: number
  readonly update_time: number
}

/** The `game_projects` table. `game_projects` 表。 */
export const ProjectSchema = new EntitySchema<ProjectEntity>({
  name: 'GameProject',
  tableName: 'game_projects',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    owner: { type: 'varchar', length: 64 },
    title: { type: 'varchar', length: 160 },
    kind: { type: 'varchar', length: 16 },
    workspace: { type: 'text', default: '' },
    acceptance_json: { type: 'json', default: '[]' },
    status: { type: 'varchar', length: 16 },
    create_time: { type: 'bigint', default: 0 },
    update_time: { type: 'bigint', default: 0 },
  },
  indices: [],
})

/** One real-run metric row. 一行真实运行指标。 */
export interface RunMetricEntity {
  readonly run_id: string
  readonly goal_id: string
  readonly goal_title: string
  readonly owner: string
  readonly success: number
  readonly duration_ms: number
  readonly uncached_input_tokens: number
  readonly output_tokens: number
  readonly cache_read_tokens: number
  readonly cache_write_tokens: number
  readonly evidence_count: number
  readonly create_time: number
}

/** The `game_run_metrics` table. `game_run_metrics` 表。 */
export const RunMetricSchema = new EntitySchema<RunMetricEntity>({
  name: 'GameRunMetric',
  tableName: 'game_run_metrics',
  columns: {
    run_id: { type: 'varchar', length: 64, primary: true },
    goal_id: { type: 'varchar', length: 64 },
    goal_title: { type: 'varchar', length: 160 },
    owner: { type: 'varchar', length: 64, default: '' },
    success: { type: 'bigint', default: 0 },
    duration_ms: { type: 'bigint', default: 0 },
    uncached_input_tokens: { type: 'bigint', default: 0 },
    output_tokens: { type: 'bigint', default: 0 },
    cache_read_tokens: { type: 'bigint', default: 0 },
    cache_write_tokens: { type: 'bigint', default: 0 },
    evidence_count: { type: 'bigint', default: 0 },
    create_time: { type: 'bigint', default: 0 },
  },
  indices: [],
})

/** One delivered work row owned by one identity. 一行属于某身份的作品记录。 */
export interface WorkEntity {
  readonly id: string
  readonly owner: string
  readonly goal_id: string
  readonly title: string
  readonly workspace: string
  readonly evidence_json: readonly string[]
  readonly create_time: number
}

/** The `game_works` table. `game_works` 表。 */
export const WorkSchema = new EntitySchema<WorkEntity>({
  name: 'GameWork',
  tableName: 'game_works',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    owner: { type: 'varchar', length: 64 },
    goal_id: { type: 'varchar', length: 64 },
    title: { type: 'varchar', length: 160 },
    workspace: { type: 'text', default: '' },
    evidence_json: { type: 'json', default: '[]' },
    create_time: { type: 'bigint', default: 0 },
  },
  indices: [],
})
