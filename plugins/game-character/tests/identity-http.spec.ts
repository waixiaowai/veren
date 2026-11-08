/**
 * The identity rules over a real HTTP listener: a write is refused unless the
 * request carries the host's authenticated browser cookie and names the host session
 * the host bound a person to. Forging the person header, the session, or the cookie
 * is refused with a structured status, so no caller can act as somebody else.
 *
 * 真实 HTTP 监听面上的身份规则：除非请求携带宿主已认证的浏览器 Cookie 并点名宿主绑定了人的宿主会话，写操作一律
 * 拒绝。伪造人物头、会话或 Cookie 都以结构化状态被拒绝，因此没有调用方能替别人行动。
 */
import { createHmac } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { browserCookieName } from '@veren/game-auth'
import { GameError } from '../src/errors.ts'
import { principalOfRoute, type PrincipalResolver } from '../src/http.ts'
import { resolvePrincipal, type AuthSettings, type SessionPersons } from '../src/principal.ts'

/** The signing secret every case shares. 全部用例共用的签名密钥。 */
const SECRET = Buffer.alloc(32, 5)

/** What the host binds: alice is in service, carol has left. 宿主绑定：alice 在岗，carol 已离职。 */
const PERSONS: SessionPersons = {
  personOf: async (sessionId: string) => {
    if (sessionId === 'session-alice') return { personId: 'alice', departed: false }
    if (sessionId === 'session-carol') return { personId: 'carol', departed: true }
    return null
  },
}

/** The deployment's write credentials. 部署的写入凭据。 */
const SETTINGS: AuthSettings = { operatorToken: 'operator-secret', browserSessionAuth: true, secret: SECRET }

/** The real resolver the listener hands to the route pipeline. 监听器交给路由管线的真实解析器。 */
const RESOLVER: PrincipalResolver = {
  principalOfRequest: async (token, headers, secure) => await resolvePrincipal({ token, headers, secure }, SETTINGS, PERSONS),
}

/** The live listener one case talks to. 用例访问的运行中监听器。 */
let server: Server | undefined

afterEach(async () => {
  const running = server
  server = undefined
  if (running === undefined) return
  await new Promise<void>(resolve => { running.close(() => { resolve() }) })
})

/** Encode one buffer as unpadded base64url. 把缓冲区编码为无填充 base64url。 */
function b64(value: Buffer): string {
  return value.toString('base64').replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '')
}

/**
 * Mint one host cookie exactly as the host signs it.
 * @param authority - the authority the cookie is scoped to.
 * @param secret - the signing secret.
 * @returns the signed cookie value.
 */
function mintCookie(authority: string, secret: Buffer = SECRET): string {
  const body = b64(Buffer.from(JSON.stringify({ version: 1, authority, issuedAt: Date.now(), expiresAt: Date.now() + 60_000 })))
  return `v1.${body}.${b64(createHmac('sha256', secret).update(body).digest())}`
}

/**
 * Start one listener whose only route resolves a private principal, exactly as the
 * character routes do, and answer with the person it resolved.
 * @returns the listener origin.
 */
async function listen(): Promise<string> {
  const started = createServer((req, res) => {
    void (async () => {
      try {
        const principal = await principalOfRoute(RESOLVER, 'private', req)
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ ok: true, data: principal }))
      } catch (error: unknown) {
        if (error instanceof GameError) {
          res.writeHead(error.status, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ ok: false, code: error.code, message: error.message }))
          return
        }
        res.writeHead(500)
        res.end()
      }
    })()
  })
  server = started
  await new Promise<void>(resolve => { started.listen(0, '127.0.0.1', () => { resolve() }) })
  const address = started.address() as AddressInfo
  return `http://127.0.0.1:${String(address.port)}`
}

/** Send one request with the given headers. 用给定请求头发送一次请求。 */
async function call(origin: string, headers: Readonly<Record<string, string>>): Promise<{ status: number; body: { ok: boolean; code?: string; data?: { personId: string; canActForAny: boolean } } }> {
  const authority = origin.replace('http://', '')
  const cookie = `${browserCookieName(authority)}=${mintCookie(authority)}`
  const response = await fetch(`${origin}/game/character/api/characters`, { headers: { ...headers, cookie } })
  return { status: response.status, body: await response.json() as { ok: boolean; code?: string; data?: { personId: string; canActForAny: boolean } } }
}

describe('identity over real HTTP', () => {
  it('accepts the person the host binds to the presented host session', async () => {
    const origin = await listen()
    const answer = await call(origin, { 'x-game-session': 'session-alice' })
    expect(answer.status).toBe(200)
    expect(answer.body.data).toEqual({ source: 'browser', personId: 'alice', canActForAny: false })
  })

  it('refuses the same valid cookie when it claims another person', async () => {
    const origin = await listen()
    const answer = await call(origin, { 'x-game-session': 'session-alice', 'x-game-person': 'bob' })
    expect(answer.status).toBe(403)
    expect(answer.body.code).toBe('GAME_NOT_OWNER')
  })

  it('refuses a session the host did not bind and one that departed', async () => {
    const origin = await listen()
    const unbound = await call(origin, { 'x-game-session': 'session-nobody' })
    expect(unbound.status).toBe(401)
    expect(unbound.body.code).toBe('GAME_AUTH_REQUIRED')
    const departed = await call(origin, { 'x-game-session': 'session-carol' })
    expect(departed.status).toBe(403)
    expect(departed.body.code).toBe('GAME_FORBIDDEN')
  })

  it('refuses a request with no host session and one with no cookie', async () => {
    const origin = await listen()
    const noSession = await call(origin, {})
    expect(noSession.status).toBe(401)
    const authority = origin.replace('http://', '')
    const response = await fetch(`${origin}/game/character/api/characters`, { headers: { 'x-game-session': 'session-alice' } })
    expect(response.status).toBe(401)
    expect(authority).not.toBe('')
  })

  it('refuses a cookie signed with another secret', async () => {
    const origin = await listen()
    const authority = origin.replace('http://', '')
    const forged = `${browserCookieName(authority)}=${mintCookie(authority, Buffer.alloc(32, 9))}`
    const response = await fetch(`${origin}/game/character/api/characters`, {
      headers: { cookie: forged, 'x-game-session': 'session-alice' },
    })
    expect(response.status).toBe(401)
  })

  it('accepts the operator management plane with its token, not with a browser session', async () => {
    const origin = await listen()
    const answer = await call(origin, { 'x-game-token': 'operator-secret', 'x-game-operator-target': 'bob' })
    expect(answer.status).toBe(200)
    expect(answer.body.data).toEqual({ source: 'operator', personId: 'bob', canActForAny: true })
    const forged = await call(origin, { 'x-game-token': 'operator-secret-2', 'x-game-session': 'session-alice' })
    expect(forged.status).toBe(200)
    expect(forged.body.data?.canActForAny).toBe(false)
  })
})
