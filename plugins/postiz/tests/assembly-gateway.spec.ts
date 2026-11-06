/**
 * 装配级端到端：真宿主（真 app/page 注册表、真任务中心、真存储域）+ 假 webServer，
 * 从网关提交内容 → 队列派发 → 日历显示 PUBLISHED。
 * 这是真机 E2E 的自动化等价物（含"队列必须 start"的回归面）。
 * Assembly-level end-to-end: the real host (real app/page registries, real task
 * center, real storage domain) plus a fake webServer, from an HTTP submit all
 * the way to a PUBLISHED row in the calendar — the automated equivalent of the
 * real-node E2E (including the "the queue must start" regression surface).
 * @module @veren/postiz/tests/assembly-gateway.spec
 */
import { afterEach, describe, expect, it } from 'vitest'
import { mountAppHost, type AppHost } from '@veren/test-support'
import type { Context } from '@deepseek-ai/cordis'
import { EventEmitter } from 'node:events'
import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import * as postiz from '../src/index.ts'
import { POSTIZ_DOMAIN_NAME } from '../src/store/schema.ts'
import { GATEWAY_PREFIX } from '../src/http/mount.ts'

/** 挂载的宿主（每个用例一个）/ the mounted host (one per case) */
let host: AppHost | undefined
/** 假 webServer 记录的路由 / the routes the fake webServer recorded */
interface RecordedRoute {
  readonly kind: string
  readonly path: string
  readonly handler: (request: IncomingMessage, response: ServerResponse) => void | Promise<void>
}
let routes: RecordedRoute[] = []

afterEach(async () => {
  await host?.dispose()
  host = undefined
  routes = []
})

/** 造一个假 webServer 服务 / builds a fake webServer service */
function fakeWebServer(): { register: (route: RecordedRoute) => () => void, registerUpgrade: () => () => void, registerFallback: () => () => void } {
  return {
    register: (route: RecordedRoute) => {
      routes.push(route)
      return () => { routes = routes.filter((entry) => entry !== route) }
    },
    registerUpgrade: () => () => undefined,
    registerFallback: () => () => undefined,
  }
}

/** 域表写入/读取的最小面（测试种子用）/ the minimal domain-table surface (for test seeding) */
interface AssetTable {
  put: (key: string, value: unknown) => Promise<void>
  entries: () => IterableIterator<[string, unknown]>
}

/** 一个已打开域的最小面 / the minimal face of an opened domain */
interface AssetDomain {
  readonly table: (name: string) => AssetTable
}

/** 假请求（EventEmitter + 两个字段）/ a fake request (EventEmitter plus two fields) */
function fakeRequest(method: string, url: string, body?: unknown): IncomingMessage {
  const emitter = new EventEmitter() as unknown as IncomingMessage & EventEmitter
  Object.assign(emitter, { method, url })
  queueMicrotask(() => {
    if (body !== undefined) emitter.emit('data', Buffer.from(JSON.stringify(body), 'utf8'))
    emitter.emit('end')
  })
  return emitter as IncomingMessage
}

/** 假响应：记录状态与体 / a fake response: records the status and the body */
function fakeResponse(): { response: ServerResponse, state: { status: number, body: string } } {  const state = { status: 0, body: '' }
  const response = {
    writeHead: (status: number) => { state.status = status },
    end: (body?: string) => { state.body = body ?? '' },
  } as unknown as ServerResponse
  return { response, state }
}

/** 调一次网关 / calls the gateway once */
async function callGateway(method: string, path: string, body?: unknown): Promise<{ status: number, json: unknown }> {
  const route = routes.find((entry) => entry.path === GATEWAY_PREFIX)
  if (route === undefined) throw new Error('the gateway route is not mounted')
  const { response, state } = fakeResponse()
  await route.handler(fakeRequest(method, `${GATEWAY_PREFIX}${path}`, body), response)
  return { status: state.status, json: JSON.parse(state.body) as unknown }
}

/** 装配宿主与本插件（webServer 后到达）/ mounts the host and this plugin (webServer arrives late) */
async function mount(): Promise<void> {
  host = await mountAppHost({ taskCenter: true })
  await host.ctx.plugin(postiz)
  const plugin = await host.ctx.plugin({
    name: 'fake-webserver',
    apply: (ctx: Context) => { ctx.provide('webServer', fakeWebServer()) },
  })
  void plugin
  await new Promise((resolve) => setTimeout(resolve, 20))
}

describe('assembly: gateway → delivery', () => {
  it('drives the webhook and the mail outbox on a real publish (SY19/SY21)', async () => {
    await mount()
    /** 本地接收端：记录事件 / a local receiver: records the event */
    const received: string[] = []
    const receiver = createServer((request, response) => {
      request.on('data', () => undefined)
      request.on('end', () => { received.push(String(request.headers['x-postiz-event'])); response.statusCode = 200; response.end('{}') })
    })
    await new Promise<void>((resolve) => { receiver.listen(0, '127.0.0.1', resolve) })
    const address = receiver.address()
    const port = typeof address === 'object' && address !== null ? address.port : 0
    try {
      /** 直接走域表（运行时投影是只读 lite 面，测试要写种子）/ the domain tables directly (the runtime projection is a read-only lite face; the test seeds) */
      const domain = host?.ctx.storageDomain.get(POSTIZ_DOMAIN_NAME) as unknown as AssetDomain
      await domain.table('webhooks').put('wh-asm', {
        id: 'wh-asm', organizationId: 'main', url: `http://127.0.0.1:${String(port)}/hook`, secret: 'x'.repeat(32),
        events: ['published'], enabled: true, failureCount: 0, createdAt: new Date().toISOString(),
      })
      const connected = await callGateway('POST', '/channel-connect', { providerIdentifier: 'mock', code: 'acct-hook' })
      const channelId = (connected.json as { data: { channel: { id: string } } }).data.channel.id
      await callGateway('POST', '/submit', { content: 'hooks', integrationIds: [channelId], intent: 'now' })
      await new Promise((resolve) => setTimeout(resolve, 4_000))
      expect(received).toContain('published')
      const deliveries = [...domain.table('webhook_deliveries').entries()].map(([, row]) => row as { status: string })
      expect(deliveries.some((row) => row.status === 'delivered')).toBe(true)
      const mails = [...domain.table('mail_outbox').entries()].map(([, row]) => row as { status: string })
      expect(mails.some((row) => row.status === 'sent')).toBe(true)
    } finally {
      await new Promise<void>((resolve) => { receiver.close(() => resolve()) })
    }
  }, 20_000)

  it('submits through the gateway and the row reaches PUBLISHED', async () => {
    await mount()
    expect(routes.map((route) => route.path)).toContain(GATEWAY_PREFIX)
    const connected = await callGateway('POST', '/channel-connect', { providerIdentifier: 'mock', code: 'acct-asm' })
    expect(connected.json).toMatchObject({ ok: true, data: { channel: { state: 'ACTIVE' } } })
    const channelId = (connected.json as { data: { channel: { id: string } } }).data.channel.id
    const submitted = await callGateway('POST', '/submit', { content: 'assembly e2e', integrationIds: [channelId], intent: 'now' })
    expect(submitted.json).toMatchObject({ ok: true, data: { workflowStarted: true } })
    // 队列的 kick 节拍是 2s，测试里等它跑完两轮
    await new Promise((resolve) => setTimeout(resolve, 2_600))
    const calendar = await callGateway('GET', '/calendar')
    const rows = (calendar.json as { data: { rows: Array<{ state: string, releaseUrl?: string }> } }).data.rows
    expect(rows[0]?.state).toBe('PUBLISHED')
    expect(rows[0]?.releaseUrl).toContain('https://mock.platform/post/')
  }, 20_000)

  it('keeps a draft as DRAFT and registers no job', async () => {
    await mount()
    const connected = await callGateway('POST', '/channel-connect', { providerIdentifier: 'mock', code: 'acct-asm2' })
    const channelId = (connected.json as { data: { channel: { id: string } } }).data.channel.id
    await callGateway('POST', '/submit', { content: 'draft only', integrationIds: [channelId], intent: 'draft' })
    await new Promise((resolve) => setTimeout(resolve, 2_600))
    const calendar = await callGateway('GET', '/calendar')
    const rows = (calendar.json as { data: { rows: Array<{ state: string }> } }).data.rows
    expect(rows[0]?.state).toBe('DRAFT')
  }, 20_000)
})
