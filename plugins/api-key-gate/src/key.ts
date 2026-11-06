/**
 * Constant-time verification of the configured access key.
 *
 * The comparison never short-circuits on content and never leaks the key: a
 * length mismatch is reported without calling `timingSafeEqual` (which throws
 * on unequal buffers), and matching bytes are compared with
 * `timingSafeEqual` so timing reveals neither the key nor its prefix.
 *
 * 固定访问密钥的常量时间校验。
 *
 * 比较过程绝不按内容短路、绝不泄露密钥：长度不等时不调用
 * `timingSafeEqual`（长度不等会抛错）而直接判否，等长时用 `timingSafeEqual`
 * 逐字节比较，因此耗时既不暴露密钥也不暴露其前缀。
 * @module src/key
 */

import { timingSafeEqual } from 'node:crypto'
import type { GateRequest } from './types.js'

/** Header name used when the key is not carried in the query string. 当 key 不走查询串时使用的请求头名。 */
export const DEFAULT_KEY_HEADER = 'x-dsh-api-key'

/** Query parameter name carrying the key. 承载 key 的查询参数名。 */
export const KEY_QUERY = 'apiKey'

/**
 * Compare a supplied key against the configured one in constant time.
 * @param supplied - the key the request carried.
 * @param expected - the configured key.
 * @returns true only for an exact byte-for-byte match.
 */
export function keysMatch(supplied: string, expected: string): boolean {
  const actual = Buffer.from(supplied, 'utf8')
  const wanted = Buffer.from(expected, 'utf8')
  // Unequal lengths cannot be equal, and timingSafeEqual throws on them.
  // 长度不等不可能相等，且 timingSafeEqual 对不等长会抛错。
  if (actual.byteLength !== wanted.byteLength) return false
  return timingSafeEqual(actual, wanted)
}

/** Read one header as a single string; repeated headers are rejected as ambiguous. 读取单个请求头为字符串；重复头视为歧义而拒绝。 */
function headerValue(headers: GateRequest['headers'], name: string): string | undefined {
  const value = headers[name.toLowerCase()]
  if (typeof value === 'string') return value
  // An array means the header was sent more than once: refusing beats guessing.
  // 数组表示该头被发送了多次：拒绝优于猜测。
  return undefined
}

/** Read the key from the request URL's query string. 从请求 URL 查询串读取 key。 */
function keyFromQuery(req: GateRequest): string | undefined {
  if (req.url === undefined) return undefined
  const url = new URL(req.url, 'http://dsh.invalid')
  const values = url.searchParams.getAll(KEY_QUERY)
  // Repeated keys are ambiguous; only exactly one is acceptable.
  // 重复 key 存在歧义；只接受恰好一个。
  return values.length === 1 ? values[0] : undefined
}

/**
 * Extract the access key a request carries.
 * @param req - the incoming request.
 * @param headerName - header to consult, or `undefined` to refuse header keys.
 * @param allowQuery - whether the query string may carry the key.
 * @returns the supplied key, or `undefined` when none is present.
 */
export function suppliedKey(
  req: GateRequest,
  headerName: string | undefined,
  allowQuery: boolean,
): string | undefined {
  const fromHeader = headerName === undefined ? undefined : headerValue(req.headers, headerName)
  if (fromHeader !== undefined && fromHeader !== '') return fromHeader
  return allowQuery ? keyFromQuery(req) : undefined
}

/**
 * Decide whether a request may exchange its key for a browser session.
 * @param req - the incoming request.
 * @param expected - the configured key.
 * @param options - which carriers are accepted.
 * @returns true only when a supplied key matches the configured one.
 */
export function admitsKey(
  req: GateRequest,
  expected: string,
  options: { readonly headerName?: string | undefined, readonly allowQuery: boolean },
): boolean {
  const supplied = suppliedKey(req, options.headerName, options.allowQuery)
  return supplied !== undefined && keysMatch(supplied, expected)
}

/**
 * Report whether the request carried any key at all, to distinguish a missing
 * key from a wrong one without echoing either.
 * @param req - the incoming request.
 * @param options - which carriers are accepted.
 * @returns true when a non-empty key was supplied.
 */
export function carriesKey(
  req: GateRequest,
  options: { readonly headerName?: string | undefined, readonly allowQuery: boolean },
): boolean {
  return suppliedKey(req, options.headerName, options.allowQuery) !== undefined
}
