/**
 * Listener fact resolution across host builds.
 * 跨宿主构建的监听器事实解析。
 */

import { describe, expect, it, vi } from 'vitest'
import { resolveListenerFacts } from '../src/listener.ts'
import type { GateWebServer } from '../src/listener.ts'

describe('resolveListenerFacts', () => {
  it('prefers the live getOrigin() reading', () => {
    const warn = vi.fn()
    const webServer = {
      getOrigin: () => 'http://127.0.0.1:3080',
      port: 4000,
      host: '0.0.0.0',
    } as unknown as GateWebServer
    expect(resolveListenerFacts(webServer, 'http://ignored', warn)).toEqual({ origin: 'http://127.0.0.1:3080' })
    expect(warn).not.toHaveBeenCalled()
  })

  it('falls back to the explicit publicOrigin', () => {
    const warn = vi.fn()
    const webServer = { port: 3080, host: '127.0.0.1' } as unknown as GateWebServer
    expect(resolveListenerFacts(webServer, 'https://app.example', warn)).toEqual({ origin: 'https://app.example' })
    expect(warn).not.toHaveBeenCalled()
  })

  it('derives a plain-HTTP origin from host and port and warns', () => {
    const warn = vi.fn()
    const webServer = { port: 3080, host: '127.0.0.1' } as unknown as GateWebServer
    expect(resolveListenerFacts(webServer, '', warn)).toEqual({ origin: 'http://127.0.0.1:3080' })
    expect(warn).toHaveBeenCalledOnce()
  })

  it('treats an empty publicOrigin as absent', () => {
    const webServer = { port: 3080, host: '127.0.0.1' } as unknown as GateWebServer
    expect(resolveListenerFacts(webServer, '', () => {}).origin).toBe('http://127.0.0.1:3080')
  })

  it('fails loudly when the build exposes no fact at all', () => {
    const webServer = {} as unknown as GateWebServer
    expect(() => resolveListenerFacts(webServer, undefined, () => {}))
      .toThrow(/neither webServer\.getOrigin\(\)\/protocol nor port\/host/u)
  })
})
