/**
 * Production tables: the craft order that turns a life profession's work into a
 * reviewable, immutable published version.
 *
 * The review fee is paid when the order is funded and is never refunded by a
 * rejection, because the review resources were already spent. What a rejection
 * must preserve is the author's work: the draft row and its evidence stay, which
 * is why the status moves to `rejected` instead of deleting the row.
 *
 * 生产表：把生活职业的劳动变成可审核、不可变已发布版本的生产单。
 *
 * 审核费在资助时支付，被拒也不退，因为审核资源已经消耗。拒绝必须保留作者的工作：草稿行与
 * 证据保留，因此状态进入 `rejected` 而不是删除行。
 *
 * @module @veren/economy-store/craft
 */

import { EntitySchema } from '@veren/orm'
import { auditColumns, body, code, counter, index, money, optionalCode, optionalMoney, stringList, unique } from './columns.ts'

/** One production order. 一条生产单。 */
export interface EconomyCraftEntity {
  id: string
  author_id: string
  author_controller: string
  /** `tool` or `skill`. 道具或技能。 */
  kind: string
  title: string
  /** Where the submitted artifact lives. 提交产物的位置。 */
  artifact_ref: string
  dependencies: readonly string[]
  test_evidence: readonly string[]
  /** A state from `CRAFT_STATUSES`. `CRAFT_STATUSES` 中的状态。 */
  status: string
  /** The non-refundable review fee, in VC. 不可退的 VC 审核费。 */
  review_fee: number
  /** The price the author will sell the published product at. 作者发布后的售价。 */
  price: number
  /** The license terms buyers will receive. 买方获得的授权方式。 */
  license_mode: string
  /** The use count of a counted license. 次数型授权的次数。 */
  license_uses: number | null
  /** The transaction that paid the fee. 支付审核费的交易。 */
  transaction_id: string | null
  reviewer_id: string | null
  /** The version created when the order published. 通过后创建的版本。 */
  version_id: string | null
  reject_reason: string | null
  idempotency_key: string
  create_time: number
  update_time: number
}

/** The `economy_crafts` table; the unique key makes a retried submission one order. `economy_crafts` 表；唯一键使重试提交成为一张单。 */
export const CraftSchema = new EntitySchema<EconomyCraftEntity>({
  name: 'EconomyCraft',
  tableName: 'economy_crafts',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    author_id: code(64),
    author_controller: code(64),
    kind: code(8),
    title: code(200),
    artifact_ref: code(512),
    dependencies: stringList(),
    test_evidence: stringList(),
    status: code(16),
    review_fee: counter(),
    price: counter(),
    license_mode: code(16),
    license_uses: optionalMoney(),
    transaction_id: optionalCode(64),
    reviewer_id: optionalCode(64),
    version_id: optionalCode(64),
    reject_reason: { type: 'text', nullable: true },
    idempotency_key: code(160),
    ...auditColumns(),
  },
  indices: [
    unique('economy_crafts_key_uq', ['idempotency_key']),
    index('economy_crafts_author', ['author_id']),
    index('economy_crafts_status', ['status']),
  ],
})

/** One reputation event; append-only, never purchasable. 一条声望事件；只追加，不可购买。 */
export interface EconomyReputationEntity {
  id: string
  person_id: string
  /** The reputation dimension, e.g. `delivery` or `review`. 声望维度，如交付或审核。 */
  dimension: string
  /** Signed; the sign carries the direction. 带符号；符号即方向。 */
  delta: number
  /** The stable reason key. 稳定原因键。 */
  reason: string
  /** The record the event is about. 事件对应的记录。 */
  reference_id: string
  create_time: number
}

/** The `economy_reputation` table. `economy_reputation` 表。 */
export const ReputationSchema = new EntitySchema<EconomyReputationEntity>({
  name: 'EconomyReputation',
  tableName: 'economy_reputation',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    person_id: code(64),
    dimension: code(32),
    delta: { type: 'integer', default: 0 },
    reason: code(64),
    reference_id: code(64),
    create_time: money(),
  },
  indices: [index('economy_reputation_person', ['person_id'])],
})

/** One negotiation proposal attached to an economic reference. 挂在经济引用上的一条协商提议。 */
export interface EconomyNegotiationEntity {
  id: string
  /** `quest`, `listing`, `order` or `settlement`. 任务、目录、订单或结算。 */
  reference_kind: string
  reference_id: string
  /** The economic revision the proposal was made against. 提议针对的经济版本。 */
  revision: number
  proposer_id: string
  proposer_controller: string
  body: string
  /** The proposed new amount, when the negotiation is about a price. 议价提议的新金额。 */
  amount: number | null
  /** `open`, `accepted` or `rejected`. 待定、已接受或已拒绝。 */
  status: string
  create_time: number
  decided_at: number | null
}

/** The `economy_negotiations` table; a chat promise never changes money by itself. `economy_negotiations` 表；聊天承诺本身永不改钱。 */
export const NegotiationSchema = new EntitySchema<EconomyNegotiationEntity>({
  name: 'EconomyNegotiation',
  tableName: 'economy_negotiations',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    reference_kind: code(16),
    reference_id: code(64),
    revision: { type: 'integer', default: 1 },
    proposer_id: code(64),
    proposer_controller: code(64),
    body: body(),
    amount: optionalMoney(),
    status: code(16),
    create_time: money(),
    decided_at: optionalMoney(),
  },
  indices: [index('economy_negotiations_reference', ['reference_kind', 'reference_id'])],
})
