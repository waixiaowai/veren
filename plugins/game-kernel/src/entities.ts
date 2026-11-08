/**
 * The kernel's tables: goals, runs, append-only run events and the delivery
 * outbox that makes a cross-database reward survive a crash.
 *
 * Four conventions run through the schema: every time and counter is an epoch
 * millisecond or plain integer, every state is a short string from
 * `@veren/game-kernel/types`, one run's idempotency key is unique, and an outbox
 * row is unique per (kind, reference) so replay can never pay twice.
 *
 * 内核的表：目标、运行、只追加的运行事件，以及让跨库奖励扛住崩溃的投递 outbox。
 *
 * 四条贯穿 schema 的约定：时间与计数都是毫秒或普通整数；状态是 `@veren/game-kernel/types` 里的短字符串；
 * 一次运行的幂等键唯一；outbox 行按 (kind, reference) 唯一，因此重放绝不会付两次。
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
  /** Epoch millis before which a retryable run must not be claimed; 0 means now. 重试运行最早可领取毫秒；0 表示立即。 */
  readonly next_attempt_at: number
  /** The workspace snapshot taken just before dispatch, as JSON. 派发前取的工作区快照（JSON）。 */
  readonly snapshot_json: string
  /** The execution plan fingerprint handed to the worker. 交给执行者的执行计划指纹。 */
  readonly plan_json: string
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

/** One outbox row: a business effect that must be delivered exactly once. 一行 outbox：必须恰好投递一次的业务效果。 */
export interface OutboxEntity {
  readonly id: string
  readonly kind: string
  readonly reference: string
  readonly payload_json: string
  /** pending, delivered or failed. 待投递、已投递或失败。 */
  readonly status: string
  readonly attempts: number
  readonly last_error: string
  readonly create_time: number
  readonly update_time: number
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
    next_attempt_at: count(),
    snapshot_json: text(),
    plan_json: text(),
    ...auditColumns(),
  },
  indices: [
    index('game_runs_state', ['state']),
    index('game_runs_goal', ['goal_id']),
  ],
  uniques: [unique('game_runs_key_uq', ['idempotency_key'])],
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

/** The `game_outbox` table; one row per business effect that must survive a crash. `game_outbox` 表；每个必须扛住崩溃的业务效果一行。 */
export const OutboxSchema = new EntitySchema<OutboxEntity>({
  name: 'GameOutbox',
  tableName: 'game_outbox',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    kind: code(32),
    reference: code(200),
    payload_json: text(),
    status: code(16),
    attempts: count(),
    last_error: text(),
    ...auditColumns(),
  },
  indices: [
    index('game_outbox_status', ['status']),
  ],
  uniques: [unique('game_outbox_ref_uq', ['kind', 'reference'])],
})

/** Every kernel table, in the order the kernel owns them. 内核全部表，按其归属顺序排列。 */
export const KERNEL_ENTITIES = [GoalSchema, RunSchema, RunEventSchema, OutboxSchema] as const
