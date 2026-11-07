/**
 * Browser-session verification: accept exactly the cookies the host mints and
 * refuse expired, tampered or wrong-audience ones.
 *
 * 浏览器会话校验：只接受宿主铸出的 Cookie，拒绝过期、被篡改或受众不符的 Cookie。
 *
 * @module @veren/game-auth/tests/browser-auth
 */

import { createHash, createHmac, randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { browserCookieName, readBrowserSecret, verifyBrowserRequest } from '../src/index.ts'

const SECRET = randomBytes(32)
const AUTHORITY = '127.0.0.1:3080'
const NOW = 1_750_000_000_000

/** Encode bytes as unpadded base64url. 把字节编码为无填充 base64url。 */
function encode(value: Uint8Array): string {
  return Buffer.from(value).toString('base64').replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '')
}

/** Mint one host-style cookie value. 铸造一个宿主风格的 Cookie 值。 */
function cookieFor(payload: Readonly<Record<string, unknown>>, secret = SECRET, authority = AUTHORITY): string {
  const body = encode(Buffer.from(JSON.stringify({ ...payload, authority }), 'utf8'))
  const signature = encode(createHmac('sha256', secret).update(body).digest())
  return `v${String(payload['version'])}.${body}.${signature}`
}

/** Headers carrying one cookie for the default authority. 携带默认受众 Cookie 的请求头。 */
function headers(value: string, host = AUTHORITY): Record<string, string> {
  return { host, cookie: `${browserCookieName(host)}=${value}` }
}

/** A valid, unexpired browser payload. 一个有效未过期的浏览器载荷。 */
const ALIVE = { version: 1, issuedAt: NOW - 1_000, expiresAt: NOW + 60_000 }

describe('browser session verification', () => {
  it('accepts a live browser cookie and a live API cookie', () => {
    expect(verifyBrowserRequest({ headers: headers(cookieFor(ALIVE)) }, SECRET, NOW)).toBe(true)
    const api = { version: 2, id: 'peer_1', issuedAt: NOW - 1_000, expiresAt: NOW + 60_000 }
    expect(verifyBrowserRequest({ headers: headers(cookieFor(api)) }, SECRET, NOW)).toBe(true)
  })

  it('rejects expired, tampered, wrong-audience and wrong-secret cookies', () => {
    const expired = { version: 1, issuedAt: NOW - 120_000, expiresAt: NOW - 60_000 }
    expect(verifyBrowserRequest({ headers: headers(cookieFor(expired)) }, SECRET, NOW)).toBe(false)
    const value = cookieFor(ALIVE)
    const [version, body, signature] = value.split('.')
    const tamperedBody = encode(Buffer.from(JSON.stringify({ ...ALIVE, authority: AUTHORITY, expiresAt: NOW + 120_000 })))
    expect(verifyBrowserRequest({ headers: headers(`${version}.${tamperedBody}.${signature}`) }, SECRET, NOW)).toBe(false)
    expect(verifyBrowserRequest({ headers: headers(cookieFor(ALIVE, randomBytes(32))) }, SECRET, NOW)).toBe(false)
    expect(verifyBrowserRequest({ headers: headers(cookieFor(ALIVE), '127.0.0.1:9999') }, SECRET, NOW)).toBe(false)
    expect(verifyBrowserRequest({ headers: headers(cookieFor(ALIVE)) }, randomBytes(32), NOW)).toBe(false)
    expect(verifyBrowserRequest({ headers: { host: AUTHORITY } }, SECRET, NOW)).toBe(false)
    expect(verifyBrowserRequest({ headers: { cookie: `${browserCookieName(AUTHORITY)}=${value}` } }, SECRET, NOW)).toBe(false)
  })

  it('uses the TLS origin as the audience when the listener is secure', () => {
    const secureAuthority = 'https://dsh.example.com'
    const value = cookieFor({ version: 1, issuedAt: NOW, expiresAt: NOW + 60_000 }, SECRET, secureAuthority)
    expect(verifyBrowserRequest({
      headers: { host: 'dsh.example.com', cookie: `${browserCookieName(secureAuthority)}=${value}` }, secure: true,
    }, SECRET, NOW)).toBe(true)
    expect(verifyBrowserRequest({
      headers: { host: 'dsh.example.com', cookie: `${browserCookieName(secureAuthority)}=${value}` },
    }, SECRET, NOW)).toBe(false)
  })
})

describe('browser secret record', () => {
  it('reads a valid grant record and rejects every other record', () => {
    const secret = randomBytes(32)
    expect(readBrowserSecret({ kind: 'grant', payload: { version: 1, secret: encode(secret) } })?.equals(secret)).toBe(true)
    expect(readBrowserSecret({ kind: 'grant', payload: { version: 2, secret: encode(secret) } })).toBeUndefined()
    expect(readBrowserSecret({ kind: 'api-key', key: 'x' })).toBeUndefined()
    expect(readBrowserSecret({ kind: 'grant', payload: { version: 1, secret: 'short' } })).toBeUndefined()
    expect(readBrowserSecret(undefined)).toBeUndefined()
  })

  it('derives one cookie name per authority', () => {
    const expected = 'dsh-auth-' + encode(createHash('sha256').update(AUTHORITY).digest())
    expect(browserCookieName(AUTHORITY)).toBe(expected)
    expect(browserCookieName('other:1')).not.toBe(expected)
  })
})
