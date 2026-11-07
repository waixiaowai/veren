/**
 * Backfill run-metric owners from the kernel's goal table: early rows recorded
 * before the owner column existed can be attributed again on startup.
 * 从内核目标表回填运行指标拥有者：owner 列出现前的历史行在启动时重新归属。
 */
import { DatabaseSync } from 'node:sqlite'
import type { RunMetricBook } from './metrics.ts'

/** Read goal id to creator pairs from one kernel database, best effort. 从内核库尽力读取 goal 到创建者映射。 */
export function readGoalOwners(filename: string): ReadonlyMap<string, string> {
  const owners = new Map<string, string>()
  try {
    const db = new DatabaseSync(filename, { readOnly: true })
    try {
      const rows = db.prepare('select id, created_by from game_goals where created_by <> \'\'').all() as readonly Readonly<Record<string, unknown>>[]
      for (const row of rows) {
        const id = row['id']
        const owner = row['created_by']
        if (typeof id === 'string' && typeof owner === 'string' && owner !== '') owners.set(id, owner)
      }
    } finally {
      db.close()
    }
  } catch {
    return owners
  }
  return owners
}

/**
 * Attribute ownerless metric rows through their goal ids.
 * @param metrics - the metric book to repair.
 * @param filename - the kernel SQLite file, when present.
 * @returns how many rows were attributed.
 */
export async function backfillMetricOwners(metrics: RunMetricBook, filename: string): Promise<number> {
  return await metrics.backfillOwners(readGoalOwners(filename))
}
