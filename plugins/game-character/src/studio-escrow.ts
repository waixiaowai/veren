/**
 * The money side of one contract: the escrow account name, the agreed split
 * arithmetic and the two terminal moves — pay the splits or refund the whole
 * escrow. `StudioBook` owns the transaction; this module only computes and moves
 * money inside the caller's transaction, so a settlement and its contract close
 * commit or roll back together.
 *
 * 合同的资金侧：托管账户名、约定分成的算术以及两种终局动作——支付分成或全额退款。事务归 `StudioBook` 所有；
 * 本模块只在调用方的事务内计算与转移资金，因此结算与合同关闭一起提交或一起回滚。
 *
 * @module @veren/game-character/studio-escrow
 */

import type { EntityManager } from '@veren/orm'
import type { ContractEntity } from './entities.ts'
import type { AtomicWriter } from './tx.ts'

/** The largest split total, in basis points. 分成总和上限（基点）。 */
export const BPS_TOTAL = 10_000

/** The escrow account of one contract. 一份合同的托管账户。 */
export function escrowAccount(contractId: string): string {
  return `contract:${contractId}`
}

/** One contract's three-way split, in whole VC; the organizer keeps the remainder. 一份合同的三方分成（整数 VC），余款归组织者。 */
export function splitOf(row: ContractEntity): { readonly worker: number; readonly reviewer: number; readonly organizer: number } {
  const total = Number(row.total_vc)
  const worker = Math.floor(total * Number(row.worker_bps) / BPS_TOTAL)
  const reviewer = Math.floor(total * Number(row.reviewer_bps) / BPS_TOTAL)
  return { worker, reviewer, organizer: total - worker - reviewer }
}

/**
 * Pay the agreed splits out of escrow inside the caller's transaction.
 * @param writer - the atomic writer whose transaction the payment must join.
 * @param manager - the caller's transaction.
 * @param row - the accepted contract whose escrow is released.
 */
export async function payoutWithin(writer: AtomicWriter, manager: EntityManager, row: ContractEntity): Promise<void> {
  const escrow = escrowAccount(row.id)
  const split = splitOf(row)
  if (split.worker > 0) await writer.payWithin(manager, escrow, row.worker, split.worker, `contract:${row.id}:worker`, row.id)
  if (split.reviewer > 0) await writer.payWithin(manager, escrow, row.reviewer, split.reviewer, `contract:${row.id}:reviewer`, row.id)
  if (split.organizer > 0) await writer.payWithin(manager, escrow, row.organizer, split.organizer, `contract:${row.id}:organizer`, row.id)
}

/**
 * Refund the whole escrow to the organizer inside the caller's transaction.
 * @param writer - the atomic writer whose transaction the refund must join.
 * @param manager - the caller's transaction.
 * @param row - the accepted contract that failed verification.
 */
export async function refundWithin(writer: AtomicWriter, manager: EntityManager, row: ContractEntity): Promise<void> {
  const total = Number(row.total_vc)
  if (total <= 0) return
  await writer.payWithin(manager, escrowAccount(row.id), row.organizer, total, `contract:${row.id}:refund`, row.id)
}
