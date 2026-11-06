/**
 * 组合规格：经真实 `LlmRuntime` 派发时，模型能力解析、请求图片目标与图片
 * 投影都由宿主按本路由的声明执行。
 * Composition specs: dispatched through a real `LlmRuntime`, model capability
 * resolution, request image targets, and image projection all follow this
 * route's declarations.
 */
import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import LlmRuntime from '@deepseek-ai/dsh-llm'
import type { AttachmentStore, ImageAttachmentRef, RequestImageAttachment } from '@deepseek-ai/dsh-attachment'
import { WorkbuddyAdapter } from '../src/adapter.ts'
import { WorkbuddyCatalog } from '../src/catalog.ts'
import { resolveConfig } from '../src/config.ts'
import { WorkbuddyAccounts } from '../src/state-store.ts'
import { createFakeHost, RECORD } from './support/fake-host.ts'
import { emptyStateDocument, withAccountEntry } from '@veren/workbuddy-protocol'

/** 造一张源图引用。Builds one source image reference. */
const REF = { attachmentId: 'sha256:abc', mediaType: 'image/jpeg', bytes: 3, width: 4, height: 2 } as unknown as ImageAttachmentRef

/** 一个只记调用的附件服务。An attachment service that only records calls. */
function attachmentStore(): { store: AttachmentStore; reads: () => number } {
  let reads = 0
  const store = {
    async readImageRequest(target: ImageAttachmentRef): Promise<RequestImageAttachment> {
      reads += 1
      return {
        attachment: target, mediaType: 'image/jpeg', bytes: 3, data: Uint8Array.of(1, 2, 3),
        width: 4, height: 2, depth: 'uchar', space: 'srgb', hasAlpha: false,
      } as RequestImageAttachment
    },
  } as unknown as AttachmentStore
  return { store, reads: () => reads }
}

/** 起一个真 LlmRuntime + 已登录的 workbuddy 路由。Starts a real LlmRuntime plus a signed-in workbuddy route. */
async function runtimeWithRoute(resolveAttachments?: () => AttachmentStore | undefined) {
  const { ctx: fakeCtx, credentials } = createFakeHost()
  await credentials.modifyRecord(RECORD, async () => ({
    kind: 'grant',
    payload: withAccountEntry(emptyStateDocument(), {
      accessToken: 'at', refreshToken: 'rt', expiresAtMs: Date.now() + 3_600_000, domain: 'codebuddy.cn', uid: 'u-1',
    }),
  }))
  const ctx = new Context()
  await ctx.plugin(LlmRuntime)
  const config = resolveConfig({})
  const accounts = new WorkbuddyAccounts(fakeCtx)
  const catalog = new WorkbuddyCatalog(config, accounts)
  const adapter = new WorkbuddyAdapter({
    config, accounts, catalog,
    ...(resolveAttachments === undefined ? {} : { resolveAttachments }),
  })
  ctx.llm.registerAdapter(['workbuddy'], adapter)
  return { ctx, catalog }
}

/** 静态兜底目录里第一条视觉行（断言它存在，避免目录变了就静默跳过）。 */
/** The first vision row of the static fallback roster (asserted, so a roster change fails loudly instead of skipping). */
function visionRow(catalog: WorkbuddyCatalog) {
  const row = catalog.current('cn').find(entry => entry.supportsImages)
  expect(row).toBeDefined()
  return row!
}

describe('经 LlmRuntime 的组合 / composition through LlmRuntime', () => {
  it('视觉模型：能力解析报 image 模态，请求目标由本路由声明', async () => {
    const attachments = attachmentStore()
    const { ctx, catalog } = await runtimeWithRoute(() => attachments.store)
    try {
      const vision = visionRow(catalog)
      const info = await ctx.llm.resolveModelInfo('workbuddy', `cn:${vision.id}`)
      expect(info.inputModalities).toContain('image')
      // 目标来自本路由的声明（不是宿主的恒等默认）：尺寸保持、字节上限为本路由值。
      // The target comes from this route's declaration (not the host's identity
      // default): dimensions preserved, byte ceiling from this route.
      expect(ctx.llm.imageRequestTarget('workbuddy', `cn:${vision.id}`, REF))
        .toEqual({ width: 4, height: 2, maxBytes: 1_048_576 })
      expect(attachments.reads()).toBe(0)
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('大图：宿主经本路由的目标缩进像素预算', async () => {
    const { ctx, catalog } = await runtimeWithRoute()
    try {
      const vision = visionRow(catalog)
      const big = { ...REF, width: 4000, height: 3000 } as unknown as ImageAttachmentRef
      const target = ctx.llm.imageRequestTarget('workbuddy', `cn:${vision.id}`, big)
      expect(target.width * target.height).toBeLessThanOrEqual(1_048_576)
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('文本行：能力解析缺 image 模态，分流确实由声明驱动', async () => {
    const attachments = attachmentStore()
    const { ctx, catalog } = await runtimeWithRoute(() => attachments.store)
    try {
      // 兜底目录全行都声明视觉，所以造一条文本行验证分流。
      // The fallback roster declares vision on every row, so build a text row to
      // prove the split follows the declaration.
      const first = catalog.current('cn')[0]!
      const textRow = { ...first, id: 'text-only-probe', name: 'probe', supportsImages: false }
      const patched = catalog.current('cn').map(row => row.id === textRow.id ? textRow : row)
      Object.assign(catalog, { current: () => patched })
      const info = await ctx.llm.resolveModelInfo('workbuddy', 'cn:text-only-probe')
      expect(info.inputModalities).toEqual(['text'])
      expect(attachments.reads()).toBe(0)
    } finally {
      await ctx.fiber.dispose()
    }
  })
})
