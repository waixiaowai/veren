/**
 * 人类可读的字节数：素材大小显示 `1024 B` 不如 `1.0 KB`。
 * A human byte size: `1024 B` reads worse than `1.0 KB` on an asset card.
 * @module @veren/postiz-ui/client/format-bytes
 */

/** 单位（B/KB/MB/GB）/ the units */
const UNITS = ['B', 'KB', 'MB', 'GB'] as const

/**
 * Format a byte count with the largest sensible unit.
 * @param bytes - the raw size in bytes
 * @returns the readable size, e.g. `1.0 KB`, or `—` for an unreadable value
 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—'
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024
    unit += 1
  }
  const digits = unit === 0 ? 0 : 1
  return `${value.toFixed(digits)} ${UNITS[unit] ?? 'B'}`
}
