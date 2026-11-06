/**
 * Key verification and extraction: the security core of the gate.
 * 密钥校验与提取：门禁的安全核心。
 */

import { describe, expect, it } from 'vitest'
import { admitsKey, carriesKey, DEFAULT_KEY_HEADER, keysMatch, suppliedKey } from '../src/key.ts'
import type { GateRequest } from '../src/types.ts'

const KEY = 'fixed-key-for-tests'

/** Build a request with the given URL and headers. 用给定 URL 与请求头构造请求。 */
function request(url: string, headers: GateRequest['headers'] = {}): GateRequest {
  return { url, method: 'GET', headers }
}

describe('keysMatch', () => {
  it('accepts an exact match', () => {
    expect(keysMatch(KEY, KEY)).toBe(true)
  })

  it('rejects a different value of the same length', () => {
    expect(keysMatch('fixed-key-for-testz', KEY)).toBe(false)
  })

  it('rejects a prefix', () => {
    expect(keysMatch('fixed-key', KEY)).toBe(false)
  })

  it('rejects a shorter value without throwing on unequal buffers', () => {
    expect(keysMatch('', KEY)).toBe(false)
  })

  it('rejects a longer value', () => {
    expect(keysMatch(`${KEY}extra`, KEY)).toBe(false)
  })

  it('is case sensitive', () => {
    expect(keysMatch(KEY.toUpperCase(), KEY)).toBe(false)
  })
})

describe('suppliedKey', () => {
  it('reads the key from the query string', () => {
    expect(suppliedKey(request(`/?apiKey=${KEY}`), undefined, true)).toBe(KEY)
  })

  it('ignores the query string when disabled', () => {
    expect(suppliedKey(request(`/?apiKey=${KEY}`), undefined, false)).toBeUndefined()
  })

  it('reads the key from the configured header', () => {
    expect(suppliedKey(request('/', { [DEFAULT_KEY_HEADER]: KEY }), DEFAULT_KEY_HEADER, false)).toBe(KEY)
  })

  it('prefers the header over the query string', () => {
    const req = request(`/?apiKey=from-query`, { [DEFAULT_KEY_HEADER]: 'from-header' })
    expect(suppliedKey(req, DEFAULT_KEY_HEADER, true)).toBe('from-header')
  })

  it('treats a repeated query key as ambiguous', () => {
    expect(suppliedKey(request(`/?apiKey=a&apiKey=b`), undefined, true)).toBeUndefined()
  })

  it('treats a repeated header as ambiguous', () => {
    const req = request('/', { [DEFAULT_KEY_HEADER]: ['a', 'b'] as unknown as string })
    expect(suppliedKey(req, DEFAULT_KEY_HEADER, false)).toBeUndefined()
  })

  it('ignores an empty header so the query string can still be read', () => {
    const req = request(`/?apiKey=${KEY}`, { [DEFAULT_KEY_HEADER]: '' })
    expect(suppliedKey(req, DEFAULT_KEY_HEADER, true)).toBe(KEY)
  })

  it('returns undefined when the request has no url', () => {
    expect(suppliedKey({ method: 'GET', headers: {} }, undefined, true)).toBeUndefined()
  })
})

describe('admitsKey', () => {
  const options = { headerName: DEFAULT_KEY_HEADER, allowQuery: true }

  it('admits the configured key from the query string', () => {
    expect(admitsKey(request(`/?apiKey=${KEY}`), KEY, options)).toBe(true)
  })

  it('admits the configured key from the header', () => {
    expect(admitsKey(request('/', { [DEFAULT_KEY_HEADER]: KEY }), KEY, options)).toBe(true)
  })

  it('refuses a wrong key', () => {
    expect(admitsKey(request('/?apiKey=wrong'), KEY, options)).toBe(false)
  })

  it('refuses a request with no key', () => {
    expect(admitsKey(request('/'), KEY, options)).toBe(false)
  })

  it('refuses a query key when the query carrier is off', () => {
    expect(admitsKey(request(`/?apiKey=${KEY}`), KEY, { headerName: DEFAULT_KEY_HEADER, allowQuery: false }))
      .toBe(false)
  })
})

describe('carriesKey', () => {
  const options = { headerName: DEFAULT_KEY_HEADER, allowQuery: true }

  it('distinguishes a wrong key from a missing one', () => {
    expect(carriesKey(request('/?apiKey=wrong'), options)).toBe(true)
    expect(carriesKey(request('/'), options)).toBe(false)
  })
})
