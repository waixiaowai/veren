/**
 * Wallet tables: a version-guarded account balance, one transaction per business key
 * and its double-entry legs. The transaction's unique key is what makes issuance and
 * payment idempotent.
 *
 * 钱包表：带版本守卫的账户余额、每业务键一笔交易及其复式分录。交易的唯一键是发行与支付幂等的依据。
 *
 * @module @veren/game-character/entities/wallet
 */

import { EntitySchema } from '@veren/orm'

/** One wallet account row; `version` is the CAS guard for every balance write. 一个钱包账户行；`version` 每次余额写入的 CAS 守卫。 */
export interface WalletAccountEntity {
  readonly id: string
  readonly available: number
  readonly version: number
}

/** One wallet transaction row; `business_key` makes issuance and payment idempotent. 一行钱包交易；`business_key` 保证发行与支付幂等。 */
export interface WalletTransactionEntity {
  readonly id: string
  readonly business_key: string
  readonly kind: string
  readonly reference_id: string
  readonly create_time: number
}

/** One wallet entry row. 一行钱包分录。 */
export interface WalletEntryEntity {
  readonly id: string
  readonly transaction_id: string
  readonly account_id: string
  readonly direction: string
  readonly amount: number
  readonly create_time: number
}

/** The `game_wallet_accounts` table. `game_wallet_accounts` 表。 */
export const WalletAccountSchema = new EntitySchema<WalletAccountEntity>({
  name: 'GameWalletAccount',
  tableName: 'game_wallet_accounts',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    available: { type: 'bigint', default: 0 },
    version: { type: 'bigint', default: 0 },
  },
  indices: [],
})

/** The `game_wallet_transactions` table. `game_wallet_transactions` 表。 */
export const WalletTransactionSchema = new EntitySchema<WalletTransactionEntity>({
  name: 'GameWalletTransaction',
  tableName: 'game_wallet_transactions',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    business_key: { type: 'varchar', length: 200 },
    kind: { type: 'varchar', length: 32 },
    reference_id: { type: 'varchar', length: 64 },
    create_time: { type: 'bigint', default: 0 },
  },
  indices: [],
  uniques: [
    { name: 'game_wallet_transactions_key_uq', columns: ['business_key'], unique: true },
  ],
})

/** The `game_wallet_entries` table. `game_wallet_entries` 表。 */
export const WalletEntrySchema = new EntitySchema<WalletEntryEntity>({
  name: 'GameWalletEntry',
  tableName: 'game_wallet_entries',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    transaction_id: { type: 'varchar', length: 64 },
    account_id: { type: 'varchar', length: 64 },
    direction: { type: 'varchar', length: 8 },
    amount: { type: 'bigint', default: 0 },
    create_time: { type: 'bigint', default: 0 },
  },
  indices: [],
})
