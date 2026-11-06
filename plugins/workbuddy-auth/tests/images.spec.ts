/**
 * 图片准备规格：请求目标的缩放策略（不放大、像素预算、每边上限）。
 * Image-preparation specs: the request target's scaling policy (never enlarge,
 * pixel budget, per-side ceiling).
 */
import { describe, expect, it } from 'vitest'
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { imageDataUrl, requestImageTarget } from '../src/images.ts'

/** 只带尺寸的源图（本模块只读 width/height）。A source carrying only dimensions (this module reads width/height alone). */
function source(width: number, height: number): ImageAttachmentRef {
  return { attachmentId: 'sha256:x', mediaType: 'image/png', bytes: 1, width, height } as unknown as ImageAttachmentRef
}

describe('请求目标 / request target', () => {
  it('小图不放大：原尺寸直发', () => {
    expect(requestImageTarget(source(400, 300))).toMatchObject({ width: 400, height: 300 })
  })

  it('超像素预算按比例缩进预算，长宽比保持', () => {
    const target = requestImageTarget(source(4000, 3000))
    expect(target.width * target.height).toBeLessThanOrEqual(1_048_576)
    expect(target.width / target.height).toBeCloseTo(4 / 3, 2)
  })

  it('超长边缩到每边上限以内', () => {
    const target = requestImageTarget(source(9000, 100))
    expect(Math.max(target.width, target.height)).toBeLessThanOrEqual(2048)
  })

  it('目标是正整数（附件服务的校验要求）', () => {
    for (const [w, h] of [[1, 1], [3, 5000], [10000, 10000]] as const) {
      const target = requestImageTarget(source(w, h))
      expect(Number.isSafeInteger(target.width)).toBe(true)
      expect(Number.isSafeInteger(target.height)).toBe(true)
      expect(target.width).toBeGreaterThan(0)
      expect(target.height).toBeGreaterThan(0)
    }
  })
})

describe('data URL / data URL', () => {
  it('按媒体类型拼 base64', () => {
    expect(imageDataUrl({ mediaType: 'image/webp', data: Uint8Array.of(1, 2, 3) }))
      .toBe('data:image/webp;base64,AQID')
  })
})
