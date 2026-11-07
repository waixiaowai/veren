/**
 * 网关挂载的单元锁：只有 webServer 到达时才注册（时序不定不会静默丢失），
 * 卸载时逆序摘除路由。
 * Unit locks over the gateway mount: the route registers only once webServer
 * arrives (a different activation order can never silently drop it) and the
 * route is removed on unload.
 * @module @veren/postiz/tests/gateway-mount.spec
 */
import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { Context as CordisContext } from '@deepseek-ai/cordis'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { mountGateway, GATEWAY_PREFIX } from '../src/http/mount.ts'
import type { GatewayFaces } from '../src/http/routes.ts'
import type { PublishingStorage } from '../src/store/store.ts'

/** 假 webServer：记录注册的路由与注销调用 / a fake webServer: records registered routes and disposals */
interface FakeRoute {
  readonly kind: string
  readonly path: string
  readonly handler: (request: IncomingMessage, response: ServerResponse) => void | Promise<void>
}

/** 造一个假 webServer 服务 / builds a fake webServer service */
function fakeWebServer(): { routes: FakeRoute[], disposed: number, register: (route: FakeRoute) => () => void } {
  const routes: FakeRoute[] = []
  const state = {
    routes,
    disposed: 0,
    register: (route: FakeRoute): (() => void) => {
      routes.push(route)
      return () => {
        state.disposed += 1
        const index = routes.indexOf(route)
        if (index >= 0) routes.splice(index, 1)
      }
    },
  }
  return state
}

/** 最小 faces（网关挂载只需形状）/ the minimal faces (the mount only needs the shape) */
function facesStub(): GatewayFaces {
  return {
    store: {} as PublishingStorage,
    organizationId: 'main',
    plan: 'STANDARD',
    submit: async () => ({ group: 'g', rootPostIds: [], state: 'DRAFT', workflowStarted: false, publishAtUtc: '2026-01-01T00:00:00.000Z' }),
    schedule: async (request) => ({ publishAtUtc: request.publishAt, state: 'QUEUE', workflowId: 'post_x', workflowStarted: false }),
    deletePost: async () => ({ deleted: 1 }),
    assistantQuota: () => ({ allowed: true, used: 0, limit: 200 }),
    members: () => [],
    inviteMember: async () => ({}),
    setMemberState: async () => ({}),
    comments: () => [],
    autopostList: () => [],
    autopostSet: async () => ({}),
    autopostRun: async () => ({ created: [], skipped: [] }),
    autopostDelete: async () => ({ deleted: true }),
    analytics: async () => ({ series: [] }),
    mediaList: () => [],
    mediaIngest: async () => ({}),
    mediaDelete: async () => ({}),
    mintApiKey: async () => ({}),
    apiKeys: () => [],
    revokeApiKey: async () => ({}),
    webhooks: () => [],
    setWebhook: async () => ({ id: 'wh-1' }),
    deleteWebhook: async () => ({ deleted: true }),
    mailOutbox: () => [],
    applyAction: async () => { throw new Error('not used') },
    connectChannel: async () => { throw new Error('not used') },
  }
}

/** 提供 webServer 服务（模拟它后到达）/ provides the webServer service (simulating a later arrival) */
function provideWebServer(host: CordisContext, server: ReturnType<typeof fakeWebServer>): () => void {
  return host.provide('webServer', server) as unknown as () => void
}

describe('mountGateway', () => {
  it('registers the prefix route only after webServer arrives', async () => {
    const host = new Context()
    const server = fakeWebServer()
    mountGateway(host, facesStub())
    expect(server.routes).toHaveLength(0)
    provideWebServer(host, server)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(server.routes.map((route) => route.path)).toEqual([GATEWAY_PREFIX])
    expect(server.routes[0]?.kind).toBe('prefix')
  })

  it('removes the route when the plugin unloads', async () => {
    const host = new Context()
    const server = fakeWebServer()
    const plugin = await host.plugin({
      name: 'gateway-probe',
      apply: (ctx: CordisContext) => { mountGateway(ctx, facesStub()) },
    })
    provideWebServer(host, server)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(server.routes).toHaveLength(1)
    await plugin.dispose()
    expect(server.routes).toHaveLength(0)
  })
})
