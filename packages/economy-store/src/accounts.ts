/**
 * Money tables: accounts, balanced transactions, their entries and holds.
 *
 * The transaction row is the idempotency unit (`business_key` is unique), and
 * its entries carry the debit/credit legs that must balance. A hold is a
 * separate row so "frozen, then paid or returned" is a state a reviewer can see
 * without replaying arithmetic.
 *
 * 资金表：账户、平衡交易、交易分录与冻结。
 *
 * 交易行是幂等单位（`business_key` 唯一），其分录携带必须平衡的借贷两方。冻结是独立行，
 * 因此「先冻结，再支付或退回」是审阅者能直接看到的状态，而不必重放算术。
 *
 * @module @veren/economy-store/accounts
 */

import { EntitySchema } from '@veren/orm'
import { auditColumns, code, counter, createdColumn, index, optionalCode, unique } from './columns.ts'

/** One VC account. 一个 VC 账户。 */
export interface EconomyAccountEntity {
  id: string
  /** `person`, `user` or `system`. 人、用户或系统。 */
  owner_kind: string
  /** The person id, user id, or the fixed system account name. 人 id、用户 id 或固定系统账户名。 */
  owner_id: string
  /** The controlling subject, used for related-party detection. 控制主体，用于关联交易识别。 */
  controller_id: string
  available: number
  held: number
  create_time: number
  update_time: number
}

/** The `economy_accounts` table; one row per owner. `economy_accounts` 表；每个所有者一行。 */
export const AccountSchema = new EntitySchema<EconomyAccountEntity>({
  name: 'EconomyAccount',
  tableName: 'economy_accounts',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    owner_kind: code(16),
    owner_id: code(64),
    controller_id: code(64),
    available: counter(),
    held: counter(),
    ...auditColumns(),
  },
  indices: [
    unique('economy_accounts_owner_uq', ['owner_kind', 'owner_id']),
    index('economy_accounts_controller', ['controller_id']),
  ],
})

/** One balanced money movement. 一次平衡的资金变动。 */
export interface EconomyTransactionEntity {
  id: string
  /** The caller's idempotency key; unique, so a retry returns the first result. 调用方的幂等键；唯一，因此重试返回首次结果。 */
  business_key: string
  /** What the movement was for. 该变动为何发生。 */
  kind: string
  /** The business record the movement belongs to. 该变动所属的业务记录。 */
  reference_id: string
  create_time: number
}

/** The `economy_transactions` table; the unique business key is the idempotency guarantee. `economy_transactions` 表；唯一业务键即幂等保证。 */
export const TransactionSchema = new EntitySchema<EconomyTransactionEntity>({
  name: 'EconomyTransaction',
  tableName: 'economy_transactions',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    business_key: code(160),
    kind: code(32),
    reference_id: code(64),
    create_time: createdColumn(),
  },
  indices: [unique('economy_transactions_key_uq', ['business_key'])],
})

/** One side of a transaction. 交易的一条分录。 */
export interface EconomyEntryEntity {
  id: string
  transaction_id: string
  account_id: string
  /** `debit` takes money from the bucket; `credit` gives it. `debit` 从桶中取走；`credit` 给入。 */
  direction: string
  /** Which bucket moves: `available` or `held`. 移动哪个桶：可用或冻结。 */
  bucket: string
  amount: number
  create_time: number
}

/** The `economy_entries` table; append-only, one row per leg. `economy_entries` 表；只追加，每方一行。 */
export const EntrySchema = new EntitySchema<EconomyEntryEntity>({
  name: 'EconomyEntry',
  tableName: 'economy_entries',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    transaction_id: code(64),
    account_id: code(64),
    direction: code(8),
    bucket: code(16),
    amount: counter(),
    create_time: createdColumn(),
  },
  indices: [index('economy_entries_txn', ['transaction_id']), index('economy_entries_account', ['account_id'])],
})

/** One amount reserved for a business reference. 为某个业务引用冻结的一笔金额。 */
export interface EconomyHoldEntity {
  id: string
  account_id: string
  amount: number
  /** `quest`, `craft` or `order`. 任务、生产或订单。 */
  purpose: string
  /** The quest, craft or order id. 任务、生产单或订单 id。 */
  reference_id: string
  /** `held`, `settled` or `released`. 持有、已结算或已释放。 */
  status: string
  /** The unique key of the funding movement. 出资变动的唯一键。 */
  business_key: string
  /** The funding transaction that created the hold. 创建该冻结的出资交易。 */
  transaction_id: string
  /** The terminal transaction, once settled or released. 终局交易；结算或释放后写入。 */
  settle_transaction_id: string | null
  create_time: number
  update_time: number
}

/** The `economy_holds` table. `economy_holds` 表。 */
export const HoldSchema = new EntitySchema<EconomyHoldEntity>({
  name: 'EconomyHold',
  tableName: 'economy_holds',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    account_id: code(64),
    amount: counter(),
    purpose: code(16),
    reference_id: code(64),
    status: code(16),
    business_key: code(160),
    transaction_id: code(64),
    settle_transaction_id: optionalCode(64),
    ...auditColumns(),
  },
  indices: [
    unique('economy_holds_key_uq', ['business_key']),
    index('economy_holds_reference', ['purpose', 'reference_id']),
  ],
})
