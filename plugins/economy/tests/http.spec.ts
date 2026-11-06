/**
 * HTTP surface acceptance: the browser's routes answer through the same service
 * the page sessions use, identity comes from the seam rather than the request,
 * and a structured refusal keeps its stable code on the wire.
 *
 * HTTP 面验收：浏览器的路由经与页面会话相同的服务回答，身份来自接缝而不是请求，结构化拒绝在线上保留稳定码。
 */

import { describe, expect, it } from 'vitest'
import { EconomyHttp } from '../src/http.ts'
import type { ApiRequest, ApiResponse } from '../src/http-router.ts'
import { boot, credit, party, type Harness } from './support/harness.ts'
import type { EconomyService } from '../src/service.ts'

/** Build one plain GET request as one caller. 以某个调用方构造一个普通 GET 请求。 */
function get(path: string, who: ReturnType<typeof party> | null, query: Readonly<Record<string, string>> = {}): ApiRequest {
  return {
    method: 'GET', path, query, body: undefined,
    headers: who === null ? {} : { 'x-economy-actor': who.personId, 'x-economy-controller': who.controllerId },
  }
}

/** Build one plain POST request as one caller. 以某个调用方构造一个普通 POST 请求。 */
function post(path: string, who: ReturnType<typeof party>, body: unknown): ApiRequest {
  return {
    method: 'POST', path, query: {}, body,
    headers: { 'x-economy-actor': who.personId, 'x-economy-controller': who.controllerId },
  }
}

/** Read one successful response's data. 读一个成功响应的数据。 */
function dataOf<T>(response: ApiResponse): T {
  expect(response.status).toBe(200)
  const body = response.body as { readonly ok: boolean; readonly data: T }
  expect(body.ok).toBe(true)
  return body.data
}

/** Read one refusal's stable code. 读一个拒绝的稳定码。 */
function codeOf(response: ApiResponse): string | undefined {
  const body = response.body as { readonly code?: string }
  return body.code
}

/**
 * Publish one listing through the service so the market routes have something to read.
 * @param harness - the harness.
 * @param author - the author party.
 * @returns the listing id.
 */
async function publishListing(harness: Harness, author: ReturnType<typeof party>): Promise<string> {
  const craft = await harness.economy.crafts.create({
    author, kind: 'tool', title: 'http tool', artifactRef: 'artifact://http', dependencies: [],
    testEvidence: ['spec'], price: 30, idempotencyKey: 'http-craft',
  })
  await harness.economy.crafts.fund({ craftId: craft.id, actor: author })
  await harness.economy.crafts.advance({ craftId: craft.id, actor: author, to: 'testing' })
  await harness.economy.crafts.advance({ craftId: craft.id, actor: author, to: 'review' })
  await harness.economy.crafts.review({ craftId: craft.id, reviewer: party('reviewer'), verdict: 'approve' })
  const listing = (await harness.runtime.repos.listings.find())[0]
  return listing?.id as string
}

describe('identity and ownership', () => {
  it('tells a missing identity apart from a foreign read', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      const http = new EconomyHttp(harness.economy, harness.economy.actors)
      expect(codeOf(await http.handle(get('/wallet', null)))).toBe('ECON_IDENTITY_REQUIRED')
      const foreign = await http.handle(get('/wallet', alice, { personId: party('bob').personId }))
      expect(foreign.status).toBe(403)
      expect(codeOf(foreign)).toBe('ECON_FORBIDDEN')
      const own = await http.handle(get('/wallet', alice))
      expect(dataOf<{ readonly personId: string }>(own).personId).toBe(alice.personId)
    } finally {
      await harness.dispose()
    }
  })

  it('lists the person directory as ids only, so a founder can pick a subject to inspect', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      const bob = party('bob')
      await credit(harness, alice, 100)
      await credit(harness, bob, 100)
      const http = new EconomyHttp(harness.economy, harness.economy.actors)
      const entries = dataOf<readonly { readonly personId: string; readonly controllerId: string }[]>(
        await http.handle(get('/identities', null)),
      )
      expect(entries).toContainEqual({ personId: alice.personId, controllerId: alice.controllerId })
      expect(entries).toContainEqual({ personId: bob.personId, controllerId: bob.controllerId })
      expect(Object.keys(entries[0] ?? {})).toEqual(['personId', 'controllerId'])
    } finally {
      await harness.dispose()
    }
  })
})

describe('quests over HTTP', () => {
  it('publishes, claims, delivers and settles through the same service', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      const bob = party('bob')
      const carol = party('carol')
      await credit(harness, alice, 100)
      const http = new EconomyHttp(harness.economy, harness.economy.actors)
      const created = dataOf<{ readonly id: string }>(await http.handle(post('/quests', alice, {
        title: 'http quest', acceptance: ['done'], reward: 40, idempotencyKey: 'http-q1',
      })))
      expect(dataOf<{ readonly status: string }>(await http.handle(get(`/quests/${created.id}`, null)).then(
        response => ({ ...response, body: { ok: true, data: (response.body as { data: { quest: { status: string } } }).data.quest } } as ApiResponse),
      )).status).toBe('open')
      await http.handle(post(`/quests/${created.id}/claim`, bob, {}))
      await http.handle(post(`/quests/${created.id}/deliver`, bob, { summary: 'done over http' }))
      const settled = dataOf<{ readonly status: string }>(await http.handle(post(`/quests/${created.id}/settle`, carol, {
        verdict: 'approved', reason: 'meets criteria',
      })))
      expect(settled.status).toBe('paid')
      const open = dataOf<readonly unknown[]>(await http.handle(get('/quests', null, { status: 'open' })))
      expect(open).toHaveLength(0)
    } finally {
      await harness.dispose()
    }
  })

  it('keeps a structured refusal as a stable code', async () => {
    const harness = await boot()
    try {
      const poor = party('poor')
      const http = new EconomyHttp(harness.economy, harness.economy.actors)
      const response = await http.handle(post('/quests', poor, {
        title: 'too big', acceptance: ['done'], reward: 5, idempotencyKey: 'http-poor',
      }))
      expect(response.status).toBe(400)
      expect(codeOf(response)).toBe('ECON_INSUFFICIENT_FUNDS')
      const missing = await http.handle(get('/quests/quest_missing', null))
      expect(missing.status).toBe(404)
      expect(codeOf(missing)).toBe('ECON_NOT_FOUND')
      const unknown = await http.handle(get('/nowhere', null))
      expect(unknown.status).toBe(404)
      expect(codeOf(unknown)).toBe('ECON_NOT_FOUND')
    } finally {
      await harness.dispose()
    }
  })
})

describe('market over HTTP', () => {
  it('quotes with the caller controller and buys the snapshotted version', async () => {
    const harness = await boot()
    try {
      const author = party('author')
      const buyer = party('buyer')
      await credit(harness, author, 100)
      await credit(harness, buyer, 200)
      const listingId = await publishListing(harness, author)
      const http = new EconomyHttp(harness.economy, harness.economy.actors)
      const market = dataOf<readonly { readonly id: string }[]>(await http.handle(get('/market', null, { kind: 'tool' })))
      expect(market.map(row => row.id)).toContain(listingId)
      const quote = dataOf<{ readonly total: number; readonly versionId: string }>(
        await http.handle(get(`/market/${listingId}/quote`, buyer)),
      )
      expect(quote.total).toBe(31)
      const order = dataOf<{ readonly status: string }>(await http.handle(post('/orders', buyer, {
        quote, idempotencyKey: 'http-order',
      })))
      expect(order.status).toBe('granted')
      const licenses = dataOf<readonly { readonly version_id: string }[]>(
        await http.handle(get('/inventory', buyer)),
      )
      expect(licenses[0]?.version_id).toBe(quote.versionId)
    } finally {
      await harness.dispose()
    }
  })
})

describe('wallet, policy and craft over HTTP', () => {
  it('reads the budget, publishes parameters and lists production orders', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      await credit(harness, alice, 100)
      const http = new EconomyHttp(harness.economy, harness.economy.actors)
      const budget = dataOf<{ readonly allowance: unknown }>(await http.handle(get('/wallet', alice, { since: '0' })))
      expect(budget.allowance).toBeNull()
      const published = dataOf<{ readonly version: number }>(await http.handle(post('/policy', alice, {
        marketFeeBps: 300, craftReviewFee: 10, starterBudget: 1_000,
      })))
      expect(published.version).toBe(2)
      const policy = dataOf<{ readonly parameters: { readonly market_fee_bps: number } }>(await http.handle(get('/policy', null)))
      expect(policy.parameters.market_fee_bps).toBe(300)
      await http.handle(post('/crafts', alice, {
        kind: 'tool', title: 'http craft', artifactRef: 'artifact://h', dependencies: [],
        testEvidence: ['spec'], price: 10, idempotencyKey: 'http-craft-list',
      }))
      const crafts = dataOf<readonly unknown[]>(await http.handle(get('/craft', null, { authorId: alice.personId })))
      expect(crafts).toHaveLength(1)
    } finally {
      await harness.dispose()
    }
  })
})

/** Keep the service type referenced for readers of this spec. 保留服务类型引用。 */
export type { EconomyService }
