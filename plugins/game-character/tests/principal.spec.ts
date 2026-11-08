/**
 * Adversarial identity cases over the real verifier: the only accepted browser
 * identity is the host session the page was rendered for, read through the host's
 * agent-person binding. A request may not name its own person, an unauthenticated
 * or unbound session is refused, and a departed person may not act.
 *
 * 真实校验器上的对抗性身份用例：唯一被接受的浏览器身份是页面所代表的宿主会话，经宿主 agent-person 绑定读出。
 * 请求不得自报人物；未认证或未绑定的会话被拒绝；离职的人不得行动。
 */
import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { browserCookieName } from '@veren/game-auth'
import {
  assertActor, resolvePrincipal, type AuthSettings, type SessionPersons,
} from '../src/principal.ts'

/** The signing secret every case shares. 全部用例共用的签名密钥。 */
const SECRET = Buffer.alloc(32, 7)

/** The authority the test browser speaks to. 测试浏览器访问的 authority。 */
const HOST = '127.0.0.1:3080'

/** What one case offers as the host's session↔person binding. 用例提供的宿主会话↔人物绑定。 */
const PERSONS: SessionPersons = {
  personOf: async (sessionId: string) => {
    if (sessionId === 'session-alice') return { personId: 'alice', departed: false }
    if (sessionId === 'session-carol') return { personId: 'carol', departed: true }
    return null
  },
}

/** The deployment's write credentials. 部署的写入凭据。 */
const SETTINGS: AuthSettings = { operatorToken: 'operator-secret', browserSessionAuth: true, secret: SECRET }

/** Encode one buffer as unpadded base64url. 把一个缓冲区编码为无填充 base64url。 */
function b64(value: Buffer): string {
  return value.toString('base64').replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '')
}

/**
 * Mint the host cookie exactly as the host signs it.
 * @param authority - the request authority the cookie is scoped to.
 * @param secret - the signing secret.
 * @param version - the payload version, `v1` for a browser session.
 * @returns the signed cookie value.
 */
function mintCookie(authority: string, secret: Buffer = SECRET, version = 'v1'): string {
  const payload = JSON.stringify({ version: 1, authority, issuedAt: Date.now(), expiresAt: Date.now() + 60_000 })
  return `${version}.${b64(Buffer.from(payload))}.${b64(createHmac('sha256', secret).update(b64(Buffer.from(payload))).digest())}`
}

/** The Cookie header carrying one host session cookie for the test authority. 携带该测试 authority 宿主会话 Cookie 的 Cookie 头。 */
function cookieHeader(authority: string = HOST, secret: Buffer = SECRET): string {
  const name = browserCookieName(authority)
  return `${name}=${mintCookie(authority, secret)}`
}

/** Build one request with the host cookie and the given extra headers. 构造一次带宿主 Cookie 与附加头的请求。 */
function request(headers: Record<string, string | undefined>, token?: string) {
  const merged: Record<string, string> = { host: HOST, cookie: cookieHeader() }
  for (const [name, value] of Object.entries(headers)) if (value !== undefined) merged[name] = value
  return { token, headers: merged, secure: false }
}

describe('resolvePrincipal', () => {
  it('reads the person the host binds to the named host session', async () => {
    const principal = await resolvePrincipal(request({ 'x-game-session': 'session-alice' }), SETTINGS, PERSONS)
    expect(principal).toEqual({ source: 'browser', personId: 'alice', canActForAny: false })
  })

  it('refuses a request that claims another person over its own binding', async () => {
    const forged = request({ 'x-game-session': 'session-alice', 'x-game-person': 'bob' })
    await expect(resolvePrincipal(forged, SETTINGS, PERSONS)).rejects.toThrowError(/cannot act for the claimed bob/)
  })

  it('refuses a session header the host binds to nobody', async () => {
    const unbound = request({ 'x-game-session': 'session-unknown' })
    await expect(resolvePrincipal(unbound, SETTINGS, PERSONS)).rejects.toThrowError(/no agent-person is bound/)
  })

  it('refuses a request that names no host session', async () => {
    await expect(resolvePrincipal(request({}), SETTINGS, PERSONS)).rejects.toThrowError(/host session it acts for/)
  })

  it('refuses a browser session the host did not authenticate', async () => {
    const noCookie = { token: undefined, headers: { host: HOST, 'x-game-session': 'session-alice' }, secure: false }
    await expect(resolvePrincipal(noCookie, SETTINGS, PERSONS)).rejects.toThrowError(/not authenticated/)
  })

  it('refuses a cookie signed with another secret', async () => {
    const forged = {
      token: undefined, secure: false,
      headers: { host: HOST, cookie: cookieHeader(HOST, Buffer.alloc(32, 9)), 'x-game-session': 'session-alice' },
    }
    await expect(resolvePrincipal(forged, SETTINGS, PERSONS)).rejects.toThrowError(/not authenticated/)
  })

  it('refuses a person who has left service', async () => {
    const departed = request({ 'x-game-session': 'session-carol' })
    await expect(resolvePrincipal(departed, SETTINGS, PERSONS)).rejects.toThrowError(/has departed/)
  })

  it('refuses browser writes when the deployment disables them', async () => {
    const disabled: AuthSettings = { ...SETTINGS, browserSessionAuth: false }
    const ask = request({ 'x-game-session': 'session-alice' })
    await expect(resolvePrincipal(ask, disabled, PERSONS)).rejects.toThrowError(/not enabled/)
  })

  it('refuses a host without an agent-person service', async () => {
    const ask = request({ 'x-game-session': 'session-alice' })
    await expect(resolvePrincipal(ask, SETTINGS, undefined)).rejects.toThrowError(/no agent-person service/)
  })

  it('accepts the operator management plane only with its token', async () => {
    const operator = await resolvePrincipal(
      { token: 'operator-secret', headers: { host: HOST, 'x-game-operator-target': 'bob' }, secure: false },
      SETTINGS, undefined,
    )
    expect(operator).toEqual({ source: 'operator', personId: 'bob', canActForAny: true })
    const wrong = { token: 'guess', headers: { host: HOST, 'x-game-session': 'session-alice' }, secure: false }
    await expect(resolvePrincipal(wrong, SETTINGS, PERSONS)).rejects.toThrowError(/not authenticated/)
  })
})

describe('actor resolution', () => {
  it('lets an operator act for a named character', () => {
    expect(assertActor({ source: 'operator', personId: '', canActForAny: true }, 'bob')).toBe('bob')
    expect(() => assertActor({ source: 'operator', personId: '', canActForAny: true }, '')).toThrowError(/must name its target/)
  })

  it('refuses a browser session that names another character', () => {
    const browser = { source: 'browser' as const, personId: 'alice', canActForAny: false }
    expect(assertActor(browser, undefined)).toBe('alice')
    expect(() => assertActor(browser, 'bob')).toThrowError(/cannot act for bob/)
  })
})
