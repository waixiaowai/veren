/**
 * Accept the DSH shell's authenticated browser session on the game's own HTTP
 * surface.
 *
 * The shell mints an HttpOnly cookie named `dsh-auth-<sha256(authority)>` whose
 * value is `<version>.<base64url(payload)>.<base64url(HMAC-SHA256(secret, payload))>`.
 * This module reproduces exactly that verification against the host's
 * `client-connection/browser-session` signing secret, so a browser that already
 * signed in to the GUI can write game state without pasting an operator token.
 *
 * It is a verification adapter, not an authentication system: the host still
 * mints and expires the cookie, and an operator token remains the path for
 * scripts. A deployment enables it explicitly.
 *
 * 在游戏自己的 HTTP 面上接受 DSH 外壳已经认证的浏览器会话。
 *
 * 外壳铸出的 HttpOnly Cookie 名为 `dsh-auth-<sha256(authority)>`，值为
 * `<version>.<base64url(payload)>.<base64url(HMAC-SHA256(secret, payload))>`。
 * 本模块按同样规则、使用宿主的 `client-connection/browser-session` 签名密钥校验，
 * 因此已登录 GUI 的浏览器无需粘贴操作令牌即可写入游戏状态。
 *
 * 它是校验适配器而不是认证系统：Cookie 仍由宿主铸造与过期，脚本仍走操作令牌；
 * 部署方需显式开启。
 *
 * @module @veren/game-auth
 */

import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

/** The cookie name prefix the host uses. 宿主使用的 Cookie 名前缀。 */
const COOKIE_PREFIX = 'dsh-auth-'

/** Accepted cookie payload versions: 1 is a browser session, 2 an API operator. 接受的载荷版本：1 浏览器会话，2 API 操作者。 */
const BROWSER_VERSION = 1
const API_VERSION = 2

/** The base64url alphabet, with no padding. 无填充的 base64url 字符集。 */
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]*$/

/** One request header map, as Node exposes it. Node 暴露的请求头映射。 */
export type HeaderMap = Readonly<Record<string, string | readonly string[] | undefined>>

/** What verification reads from one request. 校验从一次请求读取的内容。 */
export interface BrowserAuthRequest {
  /** Request headers, including `host` and `cookie`. 请求头，含 `host` 与 `cookie`。 */
  readonly headers: HeaderMap
  /** Whether the listener serves TLS; changes the cookie audience spelling. 监听器是否提供 TLS；改变 Cookie 受众拼写。 */
  readonly secure?: boolean
}

/** The payload the host signs into its cookie. 宿主签入 Cookie 的载荷。 */
interface CookiePayload {
  readonly version: number
  readonly authority: string
  readonly issuedAt: number
  readonly expiresAt: number
  readonly id?: string
}

/** Read one header case-insensitively. 大小写无关地读取一个请求头。 */
function headerOf(headers: HeaderMap, name: string): string | undefined {
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== name) continue
    if (typeof value === 'string') return value
    if (Array.isArray(value)) {
      const first: unknown = value[0]
      return typeof first === 'string' ? first : undefined
    }
    return undefined
  }
  return undefined
}

/** Encode bytes as unpadded base64url. 把字节编码为无填充 base64url。 */
function encodeBase64Url(value: Uint8Array): string {
  return Buffer.from(value).toString('base64').replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '')
}

/** Decode unpadded base64url, rejecting non-canonical input. 解码无填充 base64url，拒绝非规范输入。 */
function decodeBase64Url(value: string): Buffer | undefined {
  if (!BASE64URL_PATTERN.test(value) || value.length % 4 === 1) return undefined
  const padding = '='.repeat((4 - value.length % 4) % 4)
  const decoded = Buffer.from(value.replaceAll('-', '+').replaceAll('_', '/') + padding, 'base64')
  return encodeBase64Url(decoded) === value ? decoded : undefined
}

/** The cookie audience: `host` over plain HTTP, `origin` over TLS. 受众：HTTP 用 host，TLS 用 origin。 */
function requestAudience(headers: HeaderMap, secure: boolean): string | undefined {
  const host = headerOf(headers, 'host')
  if (host === undefined) return undefined
  try {
    const url = new URL(`${secure ? 'https:' : 'http:'}//${host}`)
    return secure ? url.origin : url.host
  } catch {
    return undefined
  }
}

/** Read the exact named cookie value from a Cookie header. 从 Cookie 头读取指定名字的值。 */
function cookieValue(headerValue: string, name: string): string | undefined {
  for (const segment of headerValue.split(';')) {
    const at = segment.indexOf('=')
    if (at === -1 || segment.slice(0, at).trim() !== name) continue
    return segment.slice(at + 1).trim()
  }
  return undefined
}

/** The cookie name the host derives for one audience. 宿主为某个受众派生的 Cookie 名。 */
export function browserCookieName(authority: string): string {
  return COOKIE_PREFIX + encodeBase64Url(createHash('sha256').update(authority).digest())
}

/** Verify one HMAC signature. 校验一个 HMAC 签名。 */
function signatureOf(secret: Buffer, body: string): Buffer {
  return createHmac('sha256', secret).update(body).digest()
}

/** Verify the signature segment against the body segment. 用签名段校验正文段。 */
function signatureValid(secret: Buffer, body: string, encodedSignature: string): boolean {
  const actual = decodeBase64Url(encodedSignature)
  if (actual === undefined) return false
  const expected = signatureOf(secret, body)
  return actual.byteLength === expected.byteLength && timingSafeEqual(actual, expected)
}

/** Decode the base64url JSON body. 解码 base64url JSON 正文。 */
function decodeBody(body: string): unknown {
  const bytes = decodeBase64Url(body)
  if (bytes === undefined) return undefined
  try {
    return JSON.parse(bytes.toString('utf8')) as unknown
  } catch {
    return undefined
  }
}

/** Validate one decoded payload shape. 校验一个已解码载荷的形状。 */
function payloadOf(decoded: unknown, version: string): CookiePayload | undefined {
  if (typeof decoded !== 'object' || decoded === null) return undefined
  const record = decoded as Readonly<Record<string, unknown>>
  if (record['version'] !== BROWSER_VERSION && record['version'] !== API_VERSION) return undefined
  if (record['version'] !== (version === 'v1' ? BROWSER_VERSION : API_VERSION)) return undefined
  if (typeof record['authority'] !== 'string') return undefined
  if (!Number.isSafeInteger(record['issuedAt']) || !Number.isSafeInteger(record['expiresAt'])) return undefined
  if (record['version'] === API_VERSION && (typeof record['id'] !== 'string' || record['id'].length === 0)) return undefined
  return {
    version: record['version'] as number, authority: record['authority'],
    issuedAt: record['issuedAt'] as number, expiresAt: record['expiresAt'] as number,
    ...record['version'] === API_VERSION ? { id: record['id'] as string } : {},
  }
}

/** Decode and validate a signed cookie value. 解码并校验 Cookie 值。 */
function decodeCookie(value: string, secret: Buffer): CookiePayload | undefined {
  const parts = value.split('.')
  const version = parts[0]
  const body = parts[1]
  const encodedSignature = parts[2]
  if (parts.length !== 3 || (version !== 'v1' && version !== 'v2') || body === undefined || encodedSignature === undefined) {
    return undefined
  }
  if (!signatureValid(secret, body, encodedSignature)) return undefined
  return payloadOf(decodeBody(body), version)
}

/**
 * Extract the base64url signing secret from the host's credential record.
 * @param record - one `client-connection/browser-session` record, already read.
 * @returns the decoded secret, or undefined when the record is absent or invalid.
 */
export function readBrowserSecret(record: unknown): Buffer | undefined {
  if (typeof record !== 'object' || record === null) return undefined
  const outer = record as Readonly<Record<string, unknown>>
  if (outer['kind'] !== 'grant') return undefined
  const payload = outer['payload']
  if (typeof payload !== 'object' || payload === null) return undefined
  const inner = payload as Readonly<Record<string, unknown>>
  if (inner['version'] !== 1 || typeof inner['secret'] !== 'string') return undefined
  const decoded = decodeBase64Url(inner['secret'])
  return decoded !== undefined && decoded.byteLength === 32 ? decoded : undefined
}

/**
 * Verify that one request carries an unexpired, correctly signed host cookie.
 * @param request - headers and listener TLS mode.
 * @param secret - the host's browser-session signing secret.
 * @param now - epoch millis, injectable for tests.
 * @returns true only for a valid cookie from this authority.
 */
export function verifyBrowserRequest(request: BrowserAuthRequest, secret: Buffer, now = Date.now()): boolean {
  const secure = request.secure === true
  const authority = requestAudience(request.headers, secure)
  if (authority === undefined) return false
  const rawCookie = headerOf(request.headers, 'cookie')
  if (rawCookie === undefined) return false
  const value = cookieValue(rawCookie, browserCookieName(authority))
  if (value === undefined) return false
  const payload = decodeCookie(value, secret)
  if (payload === undefined || payload.authority !== authority) return false
  if (payload.issuedAt > now || payload.expiresAt <= now || payload.expiresAt <= payload.issuedAt) return false
  return true
}
