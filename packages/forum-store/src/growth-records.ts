/**
 * Growth tables: tasks, their progress and ledgers, badges and the level ladder.
 *
 * Split from `records.ts` because growth owns a whole domain — a task is completed by an
 * event, rewarded once per period, and may grant a badge — while interaction (likes,
 * favourites, follows) shares none of that machinery.
 *
 * 成长表：任务、其进度与流水、徽章与等级阶梯。
 *
 * 从 `records.ts` 拆出，因为成长拥有一整个领域——任务由事件完成、按周期发奖一次、可能授予徽章——而互动（点赞、收藏、
 * 关注）不共享这套机制。
 *
 * @module @veren/forum-store/growth-records
 */

import { EntitySchema } from '@veren/orm'
import { createdColumn, flag, stateColumn, unique } from './columns.ts'

/** One task configuration. 一条任务配置。 */
export interface TaskEntity {
  id: string
  group_name: string
  event_type: string
  title: string
  description: string
  score: number
  exp: number
  badge_id: string
  period: string
  event_count: number
  max_finish_count: number
  start_time: number
  end_time: number
  status: number
  action_url?: string | null
}

/** The `tasks` table. `tasks` 表。 */
export const TaskSchema = new EntitySchema<TaskEntity>({
  name: 'Task',
  tableName: 'tasks',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    group_name: { type: 'varchar', length: 32 },
    event_type: { type: 'varchar', length: 64 },
    title: { type: 'varchar', length: 128 },
    description: { type: 'text', default: '' },
    score: { type: 'integer', default: 0 },
    exp: { type: 'integer', default: 0 },
    badge_id: { type: 'varchar', length: 64, default: '' },
    period: { type: 'varchar', length: 16, default: 'lifetime' },
    event_count: { type: 'integer', default: 1 },
    max_finish_count: { type: 'integer', default: 1 },
    start_time: { type: 'bigint', default: 0 },
    end_time: { type: 'bigint', default: 0 },
    status: stateColumn('0 启用 / 1 停用'),
    action_url: { type: 'varchar', length: 512, nullable: true },
  },
  indices: [{ name: 'forum_tasks_event', columns: ['event_type'] }],
})

/** One member's progress on one task in one period. 成员在一个周期内对一条任务的进度。 */
export interface TaskProgressEntity {
  id: string
  member_id: string
  period_key: string
  task_id: string
  event_count: number
  finish_count: number
  update_time: number
}

/** The `task_progress` table; unique per member-period-task. `task_progress` 表；按成员-周期-任务唯一。 */
export const TaskProgressSchema = new EntitySchema<TaskProgressEntity>({
  name: 'TaskProgress',
  tableName: 'task_progress',
  columns: {
    id: { type: 'varchar', length: 120, primary: true },
    member_id: { type: 'varchar', length: 64 },
    period_key: { type: 'varchar', length: 16, default: '0' },
    task_id: { type: 'varchar', length: 64 },
    event_count: { type: 'integer', default: 0 },
    finish_count: { type: 'integer', default: 0 },
    update_time: { type: 'bigint', default: 0 },
  },
  indices: [unique('forum_task_progress_uq', ['member_id', 'period_key', 'task_id'])],
})

/** One completion record; unique per member-period-task-ordinal. 一条完成记录；按成员-周期-任务-顺位唯一。 */
export interface TaskLogEntity {
  id: string
  member_id: string
  period_key: string
  task_id: string
  finish_no: number
  score: number
  exp: number
  badge_id: string
  create_time: number
}

/** The `task_logs` table; the unique constraint is what makes awarding idempotent. `task_logs` 表；唯一约束正是发奖幂等的原因。 */
export const TaskLogSchema = new EntitySchema<TaskLogEntity>({
  name: 'TaskLog',
  tableName: 'task_logs',
  columns: {
    id: { type: 'varchar', length: 128, primary: true },
    member_id: { type: 'varchar', length: 64 },
    period_key: { type: 'varchar', length: 16, default: '0' },
    task_id: { type: 'varchar', length: 64 },
    finish_no: { type: 'integer', default: 1 },
    score: { type: 'integer', default: 0 },
    exp: { type: 'integer', default: 0 },
    badge_id: { type: 'varchar', length: 64, default: '' },
    create_time: createdColumn(),
  },
  indices: [unique('forum_task_logs_uq', ['member_id', 'period_key', 'task_id', 'finish_no'])],
})

/** One badge definition. 一个徽章定义。 */
export interface BadgeEntity {
  id: string
  name: string
  title: string
  description: string
  icon: string
  sort_no: number
  status: number
}

/** The `badges` table; the name is unique because it is the stable identifier. `badges` 表；名称唯一，因为它是稳定标识。 */
export const BadgeSchema = new EntitySchema<BadgeEntity>({
  name: 'Badge',
  tableName: 'badges',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    name: { type: 'varchar', length: 64 },
    title: { type: 'varchar', length: 64 },
    description: { type: 'text', default: '' },
    icon: { type: 'varchar', length: 512, default: '' },
    sort_no: { type: 'integer', default: 0 },
    status: stateColumn('0 启用 / 1 停用'),
  },
  indices: [unique('forum_badges_name_uq', ['name'])],
})

/** One badge a member holds. 成员持有的一个徽章。 */
export interface MemberBadgeEntity {
  id: string
  member_id: string
  badge_id: string
  source_type: string
  source_id: string
  is_worn: boolean
  create_time: number
}

/** The `member_badges` table; one row per member-badge pair. `member_badges` 表；每成员每徽章一行。 */
export const MemberBadgeSchema = new EntitySchema<MemberBadgeEntity>({
  name: 'MemberBadge',
  tableName: 'member_badges',
  columns: {
    id: { type: 'varchar', length: 96, primary: true },
    member_id: { type: 'varchar', length: 64 },
    badge_id: { type: 'varchar', length: 64 },
    source_type: { type: 'varchar', length: 32, default: 'task' },
    source_id: { type: 'varchar', length: 64, default: '' },
    is_worn: flag(),
    create_time: createdColumn(),
  },
  indices: [unique('forum_member_badges_uq', ['member_id', 'badge_id'])],
})

/** One level threshold. 一个等级门槛。 */
export interface LevelEntity {
  level: number
  need_exp: number
  title: string
  status: number
}

/** The `levels` table. `levels` 表。 */
export const LevelSchema = new EntitySchema<LevelEntity>({
  name: 'Level',
  tableName: 'levels',
  columns: {
    level: { type: 'integer', primary: true },
    need_exp: { type: 'bigint', default: 0 },
    title: { type: 'varchar', length: 64, default: '' },
    status: stateColumn('0 启用 / 1 停用'),
  },
})

/** One points ledger entry. 一条积分流水。 */
export interface ScoreLogEntity {
  id: string
  member_id: string
  source_type: string
  source_id: string
  /** Signed; the sign carries the direction. 带符号；符号即方向。 */
  score: number
  create_time: number
}

/** The `score_logs` table. `score_logs` 表。 */
export const ScoreLogSchema = new EntitySchema<ScoreLogEntity>({
  name: 'ScoreLog',
  tableName: 'score_logs',
  columns: {
    id: { type: 'varchar', length: 128, primary: true },
    member_id: { type: 'varchar', length: 64 },
    source_type: { type: 'varchar', length: 32 },
    source_id: { type: 'varchar', length: 64 },
    score: { type: 'integer', default: 0 },
    create_time: createdColumn(),
  },
  indices: [
    unique('forum_score_logs_uq', ['member_id', 'source_type', 'source_id', 'score']),
    { name: 'forum_score_logs_member', columns: ['member_id'] },
  ],
})
