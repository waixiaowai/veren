/**
 * The kernel's three tables: goals, runs and append-only run events.
 *
 * A goal says what must be true and when to stop. A run is one durable attempt
 * to satisfy it, leased by exactly one worker at a time. The event table is the
 * evidence trail: every transition is appended, never updated, so a restart can
 * rebuild "what happened" without trusting a process's memory.
 *
 * 内核的三张表：目标、运行与只追加的运行事件。
 *
 * 目标说明"什么必须成立"和"何时停止"。运行是满足它的一次持久尝试，同一时刻只被一个 worker 租用。
 * 事件表是证据链：每次状态转移只追加、不修改，因此重启后无需信任进程内存即可重建"发生过什么"。
 *
 * @module @veren/game-kernel/entities
 */

import { EntitySchema } from '@veren/orm'
import { auditColumns, code, count, createdColumn, index, stringList, text, unique } from './columns.ts'

/** One persisted goal row. 一行持久目标。 */
export interface GoalEntity {
  readonly id: string
  readonly title: string
  readonly description: string
  readonly acceptance_json: readonly string[]
  readonly budget_vc: number
  readonly budget_tokens: number
  readonly stop_conditions_json: string
  readonly status: string
  readonly revision: number
  readonly created_by: string
  readonly workspace: string
  readonly metadata_json: string
  readonly create_time: number
  readonly update_time: number
}

/** One persisted run row. 一行持久运行。 */
export interface RunEntity {
  readonly id: string
  readonly goal_id: string
  readonly goal_revision: number
  readonly state: string
  readonly attempt: number
  readonly lease_until: number
  readonly session_id: string
  readonly idempotency_key: string
  readonly last_error: string
  readonly evidence_json: readonly string[]
  readonly create_time: number
  readonly update_time: number
}

/** One append-only transition event row. 一行只追加的转移事件。 */
export interface RunEventEntity {
  readonly id: string
  readonly run_id: string
  readonly kind: string
  readonly payload: string
  readonly create_time: number
}

/** The `game_goals` table. `game_goals` 表。 */
export const GoalSchema = new EntitySchema<GoalEntity>({
  name: 'GameGoal',
  tableName: 'game_goals',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    title: code(160),
    description: text(),
    acceptance_json: stringList(),
    budget_vc: count(),
    budget_tokens: count(),
    stop_conditions_json: text(),
    status: code(16),
    revision: count(),
    created_by: code(64),
    workspace: text(),
    metadata_json: text(),
    ...auditColumns(),
  },
  indices: [index('game_goals_status', ['status'])],
})

/** The `game_runs` table; one row per durable attempt. `game_runs` 表；每次持久尝试一行。 */
export const RunSchema = new EntitySchema<RunEntity>({
  name: 'GameRun',
  tableName: 'game_runs',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    goal_id: code(64),
    goal_revision: count(),
    state: code(16),
    attempt: count(),
    lease_until: count(),
    session_id: code(128),
    idempotency_key: code(200),
    last_error: text(),
    evidence_json: stringList(),
    ...auditColumns(),
  },
  indices: [
    unique('game_runs_key_uq', ['idempotency_key']),
    index('game_runs_state', ['state']),
    index('game_runs_goal', ['goal_id']),
  ],
})

/** The `game_run_events` table; append-only transition facts. `game_run_events` 表；只追加的转移事实。 */
export const RunEventSchema = new EntitySchema<RunEventEntity>({
  name: 'GameRunEvent',
  tableName: 'game_run_events',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    run_id: code(64),
    kind: code(32),
    payload: text(),
    create_time: createdColumn(),
  },
  indices: [index('game_run_events_run', ['run_id'])],
})

/** Every kernel table, in the order the kernel owns them. 内核全部表，按其归属顺序排列。 */
export const KERNEL_ENTITIES = [GoalSchema, RunSchema, RunEventSchema] as const
