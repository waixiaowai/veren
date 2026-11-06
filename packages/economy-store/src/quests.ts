/**
 * Quest tables: the funded task, its one delivery and its one settlement.
 *
 * The unique on `settlements.quest_id` is what makes "at most one final
 * settlement per quest" structural: a second settlement cannot be inserted, so
 * a duplicate notification has nowhere to write. Deliveries are one per quest
 * for the same reason — a claimant resubmits by replacing its delivery, not by
 * adding a second one.
 *
 * 任务表：带托管奖励的任务、它唯一的交付与唯一的结算。
 *
 * `settlements.quest_id` 的唯一约束正是「每个任务至多一个终局结算」的结构性来源：第二条
 * 结算插不进去，重复通知无处可写。交付同理每任务一份——接取者通过替换交付重新提交，
 * 而不是新增第二条。
 *
 * @module @veren/economy-store/quests
 */

import { EntitySchema } from '@veren/orm'
import { auditColumns, body, code, createdColumn, index, money, optionalCode, optionalMoney, stringList, unique } from './columns.ts'

/** One funded task. 一条带托管奖励的任务。 */
export interface EconomyQuestEntity {
  id: string
  publisher_id: string
  publisher_controller: string
  title: string
  body: string
  requirements: readonly string[]
  acceptance: readonly string[]
  required_assets: readonly string[]
  reward: number
  hold_id: string
  /** The quest state from `QUEST_STATUSES`. `QUEST_STATUSES` 中的任务状态。 */
  status: string
  /** The linked task-center record, when the host runs one. 关联的任务中心记录。 */
  task_id: string | null
  claimant_id: string | null
  claimant_controller: string | null
  expires_at: number | null
  idempotency_key: string
  revision: number
  create_time: number
  update_time: number
}

/** The `economy_quests` table; the unique idempotency key refuses a double publish. `economy_quests` 表；唯一幂等键拒绝重复发布。 */
export const QuestSchema = new EntitySchema<EconomyQuestEntity>({
  name: 'EconomyQuest',
  tableName: 'economy_quests',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    publisher_id: code(64),
    publisher_controller: code(64),
    title: code(200),
    body: body(),
    requirements: stringList(),
    acceptance: stringList(),
    required_assets: stringList(),
    reward: money(),
    hold_id: code(64),
    status: code(16),
    task_id: optionalCode(64),
    claimant_id: optionalCode(64),
    claimant_controller: optionalCode(64),
    expires_at: optionalMoney(),
    idempotency_key: code(160),
    revision: { type: 'integer', default: 1 },
    ...auditColumns(),
  },
  indices: [
    unique('economy_quests_key_uq', ['idempotency_key']),
    index('economy_quests_publisher', ['publisher_id']),
    index('economy_quests_status', ['status']),
  ],
})

/** One delivery of one quest. 一条任务的交付。 */
export interface EconomyDeliveryEntity {
  id: string
  quest_id: string
  claimant_id: string
  summary: string
  artifacts: readonly string[]
  evidence: readonly string[]
  create_time: number
}

/** The `economy_deliveries` table; one row per quest. `economy_deliveries` 表；每任务一行。 */
export const DeliverySchema = new EntitySchema<EconomyDeliveryEntity>({
  name: 'EconomyDelivery',
  tableName: 'economy_deliveries',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    quest_id: code(64),
    claimant_id: code(64),
    summary: body(),
    artifacts: stringList(),
    evidence: stringList(),
    create_time: createdColumn(),
  },
  indices: [unique('economy_deliveries_quest_uq', ['quest_id'])],
})

/** The one settlement of one quest. 一条任务唯一的结算。 */
export interface EconomySettlementEntity {
  id: string
  quest_id: string
  /** `approved`, `rejected`, `refund` or `disputed`. 通过、拒收、退款或争议。 */
  verdict: string
  /** `disputed`, `paid` or `refunded`. 争议中、已支付或已退款。 */
  status: string
  actor_id: string
  reason: string
  evidence: readonly string[]
  transaction_id: string | null
  create_time: number
  update_time: number
}

/** The `economy_settlements` table; the unique quest id is the single-final guarantee. `economy_settlements` 表；唯一任务 id 即唯一终局保证。 */
export const SettlementSchema = new EntitySchema<EconomySettlementEntity>({
  name: 'EconomySettlement',
  tableName: 'economy_settlements',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    quest_id: code(64),
    verdict: code(16),
    status: code(16),
    actor_id: code(64),
    reason: body(),
    evidence: stringList(),
    transaction_id: optionalCode(64),
    ...auditColumns(),
  },
  indices: [unique('economy_settlements_quest_uq', ['quest_id'])],
})
