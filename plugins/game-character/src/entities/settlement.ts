/**
 * Settlement tables: the terminal settlement ledger (one row per kind and business),
 * the player-cancellation facts, and the one-time starter-package grant keyed by person.
 * The crafting-cooldown table was retired with the equipment economy in Phase C2 and stays
 * in existing databases as read-only history.
 *
 * 结算表：终局结算账本（每种业务一行）、玩家取消事实，以及按人作键的一次性起步包授予。制作冷却表已随 Phase C2
 * 的装备经济退役，作为只读历史留在既有数据库中。
 *
 * @module @veren/game-character/entities/settlement
 */

import { EntitySchema } from '@veren/orm'

/** One settlement ledger row: the business key of one final settlement. 一行结算账本：一次终局结算的业务键。 */
export interface SettlementEntity {
  readonly id: string
  /** Which business closed: quest, contract, project or work. 关闭的业务类型：委托、合同、项目或普通工作。 */
  readonly kind: string
  /** The business row id: quest id, contract id, project id or (for work) the run id. 业务行 id：委托、合同、项目 id 或普通工作时的运行 id。 */
  readonly business_id: string
  readonly run_id: string
  readonly goal_id: string
  readonly worker: string
  /** 1 when the run passed verification, 0 when it failed. 运行通过验收为 1，失败为 0。 */
  readonly passed: number
  /** The settlement fingerprint this row was written for. 写入本行的结算指纹。 */
  readonly fingerprint: string
  /** The settlement rule version that produced the row. 产生本行的结算规则版本。 */
  readonly rule_version: string
  /** Stable hash of the sorted evidence lines. 排序后证据行的稳定哈希。 */
  readonly evidence_hash: string
  readonly create_time: number
  readonly update_time: number
}

/** The `game_settlement` table: one terminal settlement per (kind, business). `game_settlement` 表：每种业务只允许一次终局结算。 */
export const SettlementSchema = new EntitySchema<SettlementEntity>({
  name: 'GameSettlement',
  tableName: 'game_settlement',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    kind: { type: 'varchar', length: 16 },
    business_id: { type: 'varchar', length: 200 },
    run_id: { type: 'varchar', length: 64 },
    goal_id: { type: 'varchar', length: 64 },
    worker: { type: 'varchar', length: 64 },
    passed: { type: 'bigint', default: 0 },
    fingerprint: { type: 'varchar', length: 64 },
    rule_version: { type: 'varchar', length: 32 },
    evidence_hash: { type: 'varchar', length: 64 },
    create_time: { type: 'bigint', default: 0 },
    update_time: { type: 'bigint', default: 0 },
  },
  indices: [],
  uniques: [
    { name: 'game_settlement_business_uq', columns: ['kind', 'business_id'], unique: true },
  ],
})

/**
 * One starter-package grant: the primary key makes "one grant per person" a database
 * fact, so replaying with a different request id can never mint a second package.
 * 一行起步包授予：主键让“每人只发一次”成为数据库事实，因此换 requestId 重放绝不可能再铸造第二份。
 */
export interface StarterGrantEntity {
  readonly person_id: string
  /** When the grant committed. 授予提交的时间。 */
  readonly create_time: number
}

/** The `game_starter_grants` table: one row per person, forever. `game_starter_grants` 表：每人一行，永久。 */
export const StarterGrantSchema = new EntitySchema<StarterGrantEntity>({
  name: 'GameStarterGrant',
  tableName: 'game_starter_grants',
  columns: {
    person_id: { type: 'varchar', length: 64, primary: true },
    create_time: { type: 'bigint', default: 0 },
  },
  indices: [],
})

/**
 * One cancellation fact: a player aborted a goal, quest, contract or project before
 * any valid delivery. It is deliberately not a settlement row — cancelled work pays
 * nothing, spends no energy and raises no proficiency; the fact only records that the
 * claim was released and why.
 * 一行取消事实：玩家在任何有效交付之前中止了目标、委托、合同或项目。它刻意不是结算行——被取消的工作
 * 不付款、不耗精力、不升熟练度；事实只记录"认领已释放"及其原因。
 */
export interface CancellationEntity {
  readonly id: string
  /** What was cancelled: quest, contract, project or goal. 被取消的对象：委托、合同、项目或目标。 */
  readonly kind: string
  /** The business row id, matching the settlement business id when there is one. 业务行 id；有结算业务键时与之同形。 */
  readonly business_id: string
  /** The person whose command cancelled it. 发出取消命令的人。 */
  readonly actor: string
  readonly reason: string
  /** The goal the cancellation came from, when a goal stop released the business. 取消来自的目标 id（目标停止释放业务时）。 */
  readonly goal_id: string
  readonly create_time: number
}

/** The `game_cancellations` table: append-only facts of player aborts. `game_cancellations` 表：玩家中止的只追加事实。 */
export const CancellationSchema = new EntitySchema<CancellationEntity>({
  name: 'GameCancellation',
  tableName: 'game_cancellations',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    kind: { type: 'varchar', length: 16 },
    business_id: { type: 'varchar', length: 200 },
    actor: { type: 'varchar', length: 64 },
    reason: { type: 'text', default: '' },
    goal_id: { type: 'varchar', length: 64, default: '' },
    create_time: { type: 'bigint', default: 0 },
  },
  indices: [
    { name: 'game_cancellations_business', columns: ['kind', 'business_id'] },
  ],
})
