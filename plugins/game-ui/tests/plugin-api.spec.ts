// @vitest-environment jsdom
/**
 * The HTTP adapter against a fake server: every plugin route is addressed exactly as
 * the mounted contract declares, every write mints a request id, the session header
 * is always sent, and a refusal keeps the server's stable code instead of turning
 * into a fake success.
 *
 * HTTP 适配器对假服务端：每条插件路由都按已挂载契约的地址精确调用、每次写入都生成请求 id、会话头始终发送，
 * 且拒绝保留服务端稳定错误码而不是变成伪造成功。
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PluginApi } from '../src/client/plugin-api.ts'
import { fail, fetchMock, ok, resetServer, routes, UUID } from './harness.ts'

/** The adapter under test, bound to one host session. 被测适配器，绑定一个宿主会话。 */
const api = new PluginApi('sess-plugin')

/** The last recorded call to one path. 某路径最后一次被记录的请求。 */
function lastCallTo(path: string): { readonly url: string; readonly init: RequestInit } {
  const found = [...fetchMock.mock.calls].reverse().find(call => new URL(call[0], 'http://127.0.0.1').pathname === path)
  if (found === undefined) throw new Error(`no call to ${path}`)
  return { url: found[0], init: found[1] }
}

/** The JSON body of one recorded write. 一次被记录写入的 JSON 请求体。 */
function bodyOf(path: string): Record<string, unknown> {
  const call = lastCallTo(path)
  return JSON.parse(String(call.init.body)) as Record<string, unknown>
}

beforeEach(() => {
  resetServer()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('public store reads', () => {
  it('lists public offers on GET /plugins with the session header', async () => {
    routes.set('GET /game/character/api/plugins', () => ok([{
      name: '@veren/x', title: 'X', summary: 's', authorPerson: 'person_a', authorCredit: 1,
      priceVc: 5, trialTokens: 10, trialMinutes: 2, upgradeNotes: 'n', currentVersion: '1.0.0', versionCount: 1,
    }]))
    const cards = await api.listOffers()
    expect(cards[0]?.name).toBe('@veren/x')
    expect(new Headers(lastCallTo('/game/character/api/plugins').init.headers).get('x-game-session')).toBe('sess-plugin')
  })

  it('addresses one detail with an encoded offer name', async () => {
    routes.set('GET /game/character/api/plugins/%40veren%2Fx', () => ok({ name: '@veren/x' }))
    await api.detail('@veren/x')
    expect(lastCallTo('/game/character/api/plugins/%40veren%2Fx')).toBeDefined()
  })
})

describe('writes', () => {
  it('buys with offer, version and a fresh request id', async () => {
    routes.set('POST /game/character/api/orders', () => ok({
      order: { id: 'order-1' }, license: { licenseId: 'license-1' }, alreadyOwned: false, reused: false,
    }))
    const result = await api.buy({ offerName: '@veren/x', version: '1.0.0' })
    expect(result.reused).toBe(false)
    const body = bodyOf('/game/character/api/orders')
    expect(body.offer).toBe('@veren/x')
    expect(body.version).toBe('1.0.0')
    expect(String(body.requestId)).toMatch(UUID)
  })

  it('starts a trial without inventing a version or limits', async () => {
    routes.set('POST /game/character/api/plugins/%40veren%2Fx/trials', () => ok({
      trial: { id: 'trial-1', status: 'running' },
      limits: { tokens: 100, minutes: 5, workspace: 'trials/person_a/trial-1', tools: ['demo_assemble'] },
    }))
    const started = await api.trial('@veren/x')
    expect(started.limits.tokens).toBe(100)
    const body = bodyOf('/game/character/api/plugins/%40veren%2Fx/trials')
    expect(Object.keys(body)).toEqual(['requestId'])
  })

  it('reports feedback with the server field names and the explicit public flag', async () => {
    routes.set('POST /game/character/api/feedback', () => ok({ id: 'feedback-1' }))
    await api.submitFeedback({
      offerName: '@veren/x', version: '1.0.0', runId: 'run-1', kind: 'bug', title: 't', body: 'b', isPublic: true,
    })
    const body = bodyOf('/game/character/api/feedback')
    expect(body.offer).toBe('@veren/x')
    expect(body.runId).toBe('run-1')
    expect(body.public).toBe(true)
    expect(body.offerName).toBeUndefined()
  })

  it('publishes a version with declared permissions and compatibilityDsh', async () => {
    routes.set('POST /game/character/api/plugins/%40veren%2Fx/versions', () => ok({ version: '1.1.0' }))
    await api.publishVersion({
      offerName: '@veren/x', version: '1.1.0', tools: ['demo_assemble'], compatibility: '>=0.2.1-rc.2 <0.3.0',
      permissions: { writesOutsideWorkspace: false, externalWrites: false, credentials: [], network: ['npm'] },
      knownIssues: [], changes: 'c', issues: [], testEvidence: ['e'], tokenCost: 10, upgradeAdvice: 'u',
    })
    const body = bodyOf('/game/character/api/plugins/%40veren%2Fx/versions')
    expect(body.compatibilityDsh).toBe('>=0.2.1-rc.2 <0.3.0')
    expect((body.permissions as Record<string, unknown>).declared).toBe(true)
    expect(body.tools).toEqual(['demo_assemble'])
  })

  it('upgrades and delists on their own routes', async () => {
    routes.set('POST /game/character/api/plugins/%40veren%2Fx/upgrade', () => ok({ license: { licenseId: 'license-2' }, paid: false, alreadyOwned: false }))
    routes.set('POST /game/character/api/plugins/%40veren%2Fx/delist', () => ok({ name: '@veren/x', status: 'delisted' }))
    const upgraded = await api.upgrade({ offerName: '@veren/x', version: '1.1.0' })
    expect(upgraded.paid).toBe(false)
    expect(bodyOf('/game/character/api/plugins/%40veren%2Fx/upgrade').version).toBe('1.1.0')
    const delisted = await api.delist('@veren/x')
    expect(delisted.status).toBe('delisted')
  })
})

describe('refusals', () => {
  it('keeps the server code when a trial has no runner', async () => {
    routes.set('POST /game/character/api/plugins/%40veren%2Fx/trials', () => fail(503, 'GAME_TRIAL_UNAVAILABLE', 'no real runner is wired'))
    let thrown: unknown
    try {
      await api.trial('@veren/x')
    } catch (error: unknown) {
      thrown = error
    }
    const error = thrown as { readonly code?: string; readonly message?: string }
    expect(error.code).toBe('GAME_TRIAL_UNAVAILABLE')
    expect(error.message).toContain('no real runner is wired')
  })
})
