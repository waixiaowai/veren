/**
 * 字节读法的锁：B/KB/MB/GB 的切换与非法输入。
 * Locks for the byte reading: switching between B/KB/MB/GB and unreadable input.
 * @module @veren/postiz-ui/tests/format-bytes.spec
 */
import { describe, expect, it } from 'vitest'
import { formatBytes } from '../src/client/format-bytes.ts'

describe('formatBytes', () => {
  it('keeps bytes whole and moves to the largest sensible unit', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(1024)).toBe('1.0 KB')
    expect(formatBytes(1536)).toBe('1.5 KB')
    expect(formatBytes(1024 * 1024)).toBe('1.0 MB')
    expect(formatBytes(1024 * 1024 * 1024 * 2)).toBe('2.0 GB')
  })

  it('answers an em dash for an unreadable size', () => {
    expect(formatBytes(-1)).toBe('—')
    expect(formatBytes(Number.NaN)).toBe('—')
  })
})
