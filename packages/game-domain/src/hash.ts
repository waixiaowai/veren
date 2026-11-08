/**
 * Stable hashing for game facts: plan fingerprints, workspace snapshots and
 * idempotency fingerprints. One implementation, so a value hashed on write is
 * the same value compared on retry.
 *
 * 游戏事实的稳定哈希：计划指纹、工作区快照与幂等指纹。只有一份实现，因此写入时算出的值与重试时比较的值
 * 完全一致。
 *
 * @module @veren/game-domain/hash
 */

import { createHash } from 'node:crypto'

/**
 * Hash an ordered list of parts into a short stable hex digest.
 * @param parts - the parts to hash, in a fixed order.
 * @returns the first 32 hex characters of the SHA-256 digest.
 */
export function fingerprintOf(parts: readonly string[]): string {
  return createHash('sha256').update(parts.join('\u001f'), 'utf8').digest('hex').slice(0, 32)
}

/** Sort keys and join them, so a map hashes the same regardless of insert order. 排序键并连接，使映射哈希与插入顺序无关。 */
export function stableMap(map: Readonly<Record<string, string | number>>): readonly string[] {
  return Object.keys(map).sort().map(key => `${key}=${String(map[key])}`)
}
