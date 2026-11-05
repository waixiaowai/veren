/**
 * The audit trail and batch actions: what the console must never do silently.
 *
 * console.md key decision 3 asks for one thing of every sensitive write — 关键写操作必须
 * 留痕 — and its §3 asks for the opposite of silence from batch actions: 批量操作必须
 * 逐项报告结果，不允许静默跳过失败项. Both are functions here because both are
 * about *reporting*, which is the only business-adjacent thing the console owns.
 *
 * 审计轨迹与批处理：运营台绝不能悄悄做的事。
 *
 * console.md 关键决策 3 对每个敏感写入只要求一件事——关键写操作必须留痕——而它的 §3 对批处理要求的是沉默的反面：
 * 批量操作必须逐项报告结果，不允许静默跳过失败项。两者都是这里的函数，因为两者都关于**报告**，而报告是运营台唯一
 * 拥有的、与业务相邻的东西。
 *
 * @module @veren/forum-console/audit
 */

import { asForumError, type MemberId, type OperateLogRecord, type Timestamp } from '@veren/forum-domain'
import type { BatchResult, ConsoleStore } from './ports.ts'

/** One operation worth recording. 一次值得记录的运维操作。 */
export interface AuditInput {
  readonly operatorId: MemberId
  /** The action's stable name, e.g. `audit.pass` or `forbidden`. 动作的稳定名称，如 `audit.pass` 或 `forbidden`。 */
  readonly opType: string
  /** The kind of object acted on. 被操作对象的种类。 */
  readonly dataType: string
  /** The object's id, or `''` when the action has no single target. 对象编号，动作没有单一目标时为 `''`。 */
  readonly dataId: string
  readonly description?: string | undefined
  readonly ip?: string | undefined
  readonly userAgent?: string | undefined
  readonly referer?: string | undefined
}

/**
 * Record one operation.
 *
 * Append-only: nothing here can update or delete an entry, because an audit trail
 * that can be edited is not an audit trail.
 * 记录一次操作。只追加：这里没有任何东西能更新或删除记录，因为能被编辑的审计轨迹就不是审计轨迹。
 * @param store - where entries are appended.
 * @param input - the operation.
 * @param now - when it happened.
 * @returns the appended entry.
 */
export async function audit(
  store: Pick<ConsoleStore, 'appendAudit'>,
  input: AuditInput,
  now: Timestamp,
): Promise<OperateLogRecord> {
  const entry: OperateLogRecord = {
    operatorId: input.operatorId,
    opType: input.opType,
    dataType: input.dataType,
    dataId: input.dataId,
    description: input.description ?? '',
    ...(input.ip === undefined ? {} : { ip: input.ip }),
    ...(input.userAgent === undefined ? {} : { userAgent: input.userAgent }),
    ...(input.referer === undefined ? {} : { referer: input.referer }),
    createTime: now,
  }
  await store.appendAudit(entry)
  return entry
}

/**
 * Run one action against every id and report each outcome.
 *
 * A failure never aborts the batch: the operator asked for twelve bans and must
 * learn which eleven happened, rather than discovering that item three threw and
 * nine were never attempted.
 * 对每个编号执行一次动作并逐项报告结果。失败绝不中断批处理：运营者要求十二次封禁，就必须知道发生了哪十一次，而不是
 * 发现第三项抛了异常、九项从未被尝试。
 * @param ids - the targets.
 * @param action - what to do to each.
 * @returns one result per id, in input order.
 */
export async function runBatch(
  ids: readonly string[],
  action: (id: string) => Promise<void>,
): Promise<readonly BatchResult[]> {
  const results: BatchResult[] = []
  for (const id of ids) {
    try {
      await action(id)
      results.push({ id, ok: true })
    } catch (error: unknown) {
      const known = asForumError(error)
      results.push({ id, ok: false, reason: known?.message ?? describe(error) })
    }
  }
  return results
}

/**
 * Whether every item of a batch succeeded, for the caller's flash message.
 * @param results - the per-item results.
 * @returns true when nothing failed.
 */
export function batchSucceeded(results: readonly BatchResult[]): boolean {
  return results.every(item => item.ok)
}

/**
 * Render a caught value as a short reason.
 * @param error - the caught value.
 * @returns a human-readable reason.
 */
function describe(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}
