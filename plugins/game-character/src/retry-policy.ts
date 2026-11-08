/**
 * One bounded retry policy for transient SQLite lock conflicts. Only a lock-class
 * failure (`SQLITE_BUSY`, `SQLITE_LOCKED`, "database is locked") is retried with a
 * growing pause; a real business refusal — insufficient funds, a stale state, an
 * idempotency mismatch — passes straight through, so retrying can never turn a
 * refusal into a success. The policy is shared by every writer that can meet a
 * competing connection, so the codebase keeps one retry strategy instead of several.
 *
 * 瞬时 SQLite 锁冲突的单一有界重试策略。只有锁类失败（`SQLITE_BUSY`、`SQLITE_LOCKED`、
 * "database is locked"）会以递增的暂停重试；真正的业务拒绝——余额不足、状态过期、幂等不匹配——
 * 原样穿透，因此重试永远不会把拒绝变成成功。所有可能与竞争连接相遇的写入共用本策略，
 * 代码库只保留一套重试，而不是好几套。
 *
 * @module @veren/game-character/retry-policy
 */

/** How many attempts one operation gets, including the first. 一次操作的总尝试次数（含第一次）。 */
export const LOCK_RETRY_ATTEMPTS = 5

/** The first backoff pause in milliseconds; every later pause grows linearly. 首次退避毫秒；之后逐次线性增长。 */
export const LOCK_RETRY_BASE_MS = 5

/** The failure shapes SQLite uses for a transient lock conflict. SQLite 表达瞬时锁冲突的失败形态。 */
const LOCK_CONFLICT = /SQLITE_BUSY|SQLITE_LOCKED|database is locked|database table is locked/i

/** Whether a failure is only a transient SQLite lock conflict worth retrying. 判断失败是否只是值得重试的瞬时 SQLite 锁冲突。 */
export function isRetryableLockError(error: Error): boolean {
  return LOCK_CONFLICT.test(error.message)
}

/** Wait one bounded, growing pause before the next attempt. 下次尝试前等待一个有界递增的暂停。 */
export function lockBackoff(attempt: number): Promise<void> {
  const delay = LOCK_RETRY_BASE_MS * (attempt + 1)
  return new Promise(resolve => { setTimeout(resolve, delay) })
}

/**
 * Run one operation, retrying only transient lock conflicts.
 * @param operation - the work to attempt; it must be safe to run again after a rollback.
 * @param attempts - the total attempt budget, including the first attempt.
 * @returns the operation's value.
 * @throws the last lock error when the budget is exhausted, or any business error immediately.
 */
export async function retryOnLock<T>(
  operation: () => Promise<T>, attempts = LOCK_RETRY_ATTEMPTS,
): Promise<T> {
  let last: Error | undefined
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      return await operation()
    } catch (error) {
      if (!(error instanceof Error) || !isRetryableLockError(error)) throw error
      last = error
      await lockBackoff(attempt)
    }
  }
  throw last ?? new Error('the lock retry policy finished without a failure to report')
}
