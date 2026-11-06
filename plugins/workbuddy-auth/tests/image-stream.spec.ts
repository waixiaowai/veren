/**
 * 图片流规格：图片请求真的把字节送上 wire（`image_url`），且拿不到附件服务时
 * 响亮失败、不做任何网络请求。
 * Image stream specs: an image request really puts bytes on the wire
 * (`image_url`), and a missing attachment service fails loud without any
 * network request.
 */
import { describe, expect, it } from 'vitest'
import { createServer, type Server } from 'node:http'
import type { AttachmentStore, ImageAttachmentRef, RequestImageAttachment } from '@deepseek-ai/dsh-attachment'
import type { StreamChunk } from '@deepseek-ai/dsh-llm'
import { WorkbuddyAdapter } from '../src/adapter.ts'
import { WorkbuddyCatalog } from '../src/catalog.ts'
import { resolveConfig } from '../src/config.ts'
import { WorkbuddyAccounts } from '../src/state-store.ts'
import { createFakeHost, RECORD, type FakeCredentials, type FakeHost } from './support/fake-host.ts'
import { emptyStateDocument, withAccountEntry } from '@veren/workbuddy-protocol'

/** 与 adapter.spec 同形的源图。The source image, same shape as adapter.spec. */
const REF = { attachmentId: 'sha256:abc', mediaType: 'image/jpeg', bytes: 3, width: 4, height: 2 } as unknown as ImageAttachmentRef

const SSE = 'data: {"choices":[{"index":0,"delta":{"content":"ok"},"finish_reason":null}]}\n\ndata: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n'

/** 起一个只回 SSE 的 chat mock，并记下请求体。Starts an SSE-only chat mock that records request bodies. */
async function startChatMock(): Promise<{ origin: string; bodies: string[]; close: () => Promise<void> }> {
  const bodies: string[] = []
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', chunk => chunks.push(chunk as Buffer))
    req.on('end', () => {
      bodies.push(Buffer.concat(chunks).toString('utf8'))
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.end(SSE)
    })
  })
  await new Promise<void>(resolve => { server.listen(0, '127.0.0.1', resolve) })
  const address = server.address()
  const port = typeof address === 'object' && address !== null ? address.port : 0
  return {
    origin: `http://127.0.0.1:${port}`,
    bodies,
    close: () => new Promise(resolve => { server.close(() => resolve()) }),
  }
}

/** 已登录一个 CN 账号的适配器。An adapter with one signed-in CN account. */
async function signedInAdapter(baseUrl: string, resolveAttachments?: () => AttachmentStore | undefined) {
  const host: FakeHost = createFakeHost()
  const credentials: FakeCredentials = host.credentials
  await credentials.modifyRecord(RECORD, async () => ({
    kind: 'grant',
    payload: withAccountEntry(emptyStateDocument(), {
      accessToken: 'at', refreshToken: 'rt', expiresAtMs: Date.now() + 3_600_000, domain: 'codebuddy.cn', uid: 'u-1',
    }),
  }))
  const config = resolveConfig({})
  const accounts = new WorkbuddyAccounts(host.ctx)
  const catalog = new WorkbuddyCatalog(config, accounts, Date.now, baseUrl)
  const adapter = new WorkbuddyAdapter({
    config, accounts, catalog, baseUrl,
    ...(resolveAttachments === undefined ? {} : { resolveAttachments }),
  })
  return adapter
}

/** 收割全部块。Collects every chunk. */
async function collect(chunks: AsyncIterable<StreamChunk>): Promise<StreamChunk[]> {
  const out: StreamChunk[] = []
  for await (const chunk of chunks) out.push(chunk)
  return out
}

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

describe('图片流 / image stream', () => {
  it('附件服务换出请求版本后 wire 上是 image_url；同图一个请求只解码一次', async () => {
    const mock = await startChatMock()
    try {
      const attachments = attachmentStore()
      const adapter = await signedInAdapter(mock.origin, () => attachments.store)
      await collect(adapter.stream({
        provider: 'workbuddy', model: 'cn:glm-5.3',
        messages: [
          { role: 'user', content: [{ type: 'text', text: '看图' }, { type: 'image', attachment: REF }] },
          { role: 'user', content: [{ type: 'image', attachment: REF }] },
        ],
      } as never))
      expect(attachments.reads()).toBe(1)
      const sent = JSON.parse(mock.bodies[0] ?? '{}') as { messages: { content: { type: string; image_url?: { url: string } }[] }[] }
      const imagePart = sent.messages.flatMap(message => message.content).find(part => part.type === 'image_url')
      expect(imagePart?.image_url?.url).toBe('data:image/jpeg;base64,AQID')
    } finally {
      await mock.close()
    }
  })

  it('没有附件服务：响亮报 UNSUPPORTED_CONTENT，且不发任何请求', async () => {
    const mock = await startChatMock()
    try {
      const adapter = await signedInAdapter(mock.origin)
      await expect(collect(adapter.stream({
        provider: 'workbuddy', model: 'cn:glm-5.3',
        messages: [{ role: 'user', content: [{ type: 'image', attachment: REF }] }],
      } as never))).rejects.toMatchObject({ code: 'UNSUPPORTED_CONTENT' })
      expect(mock.bodies).toHaveLength(0)
    } finally {
      await mock.close()
    }
  })
})
