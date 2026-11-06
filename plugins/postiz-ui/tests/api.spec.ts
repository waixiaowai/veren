/**
 * The gateway calls' envelope handling.
 *
 * The panel treats a 4xx or 5xx as a *successful* response, so these specs pin what a
 * refusal has to keep: the gateway's own code and sentence, and — when the body is
 * not even an envelope — the HTTP status rather than a silent success. They also pin
 * the two request bodies a reader's gesture produces, including the republish flag
 * that must not appear unless it was asked for.
 *
 * 网关调用的信封处理。
 *
 * 面板把 4xx/5xx 当作**成功的响应**，因此这些测试钉住一次拒绝必须保留什么：网关自己的错误码与句子；当正文
 * 根本不是信封时，还要保留 HTTP 状态，而不是静默成功。它们同时钉住读者手势产生的两个请求体，包括那个
 * 「没被要求就不得出现」的重发标志。
 */

import { describe, expect, it } from 'vitest'
import { API_PREFIX, applyChannelAction, outcomeOf, readCalendar, rescheduleContent, submitContent } from '../src/client/api.ts'

/** One recorded request. 一次被记录的请求。 */
interface Recorded {
  readonly url: string
  readonly body: string | undefined
}

/**
 * Build a fetch that answers one canned response and records the request.
 * @param status - the HTTP status to answer.
 * @param payload - the JSON body to answer, omitted for an empty body.
 * @returns the implementation and the requests it saw.
 */
function answeringFetch(status: number, payload?: object): { readonly impl: typeof fetch, readonly calls: Recorded[] } {
  const calls: Recorded[] = []
  const impl = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    calls.push({ url: String(input), body: typeof init?.body === 'string' ? init.body : undefined })
    return new Response(payload === undefined ? null : JSON.stringify(payload), { status })
  }
  return { impl: impl as typeof fetch, calls }
}

/**
 * Build a fetch that fails at the transport level.
 * @returns an implementation that always rejects.
 */
function brokenFetch(): typeof fetch {
  const impl = async (): Promise<Response> => { throw new Error('socket closed') }
  return impl as typeof fetch
}

describe('calendar read / 日历读取', () => {
  it('unwraps the success envelope', async () => {
    const view = { rows: [], channels: [], quota: { plan: 'free', limit: 1, used: 0 } }
    const { impl, calls } = answeringFetch(200, { ok: true, data: view })
    const result = await readCalendar(impl)
    expect(result.ok).toBe(true)
    expect(calls[0]?.url).toBe(`${API_PREFIX}/calendar`)
  })

  it('keeps the gateway code and sentence of a refusal', async () => {
    const { impl } = answeringFetch(400, { ok: false, error: { code: 'VALIDATION_FAILED', message: '时刻早于当前' } })
    const result = await readCalendar(impl)
    expect(result).toEqual({ ok: false, error: { code: 'VALIDATION_FAILED', message: '时刻早于当前' } })
  })

  it('reports the HTTP status when the body is not an envelope', async () => {
    const { impl } = answeringFetch(502)
    const result = await readCalendar(impl)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('HTTP_502')
  })

  it('reports a transport failure without inventing a sentence', async () => {
    const result = await readCalendar(brokenFetch())
    expect(result).toEqual({ ok: false, error: { code: 'NETWORK', message: '' } })
  })
})

describe('writes / 写入', () => {
  it('reschedules with the schedule action and no republish flag by default', async () => {
    const { impl, calls } = answeringFetch(200, { ok: true, data: { publishAtUtc: '2026-11-07T08:30:00Z' } })
    await rescheduleContent(impl, { rootPostId: 'post-1', publishAt: '2026-11-07T08:30:00Z', republish: false })
    expect(calls[0]?.url).toBe(`${API_PREFIX}/reschedule`)
    expect(JSON.parse(calls[0]?.body ?? '{}')).toEqual({
      rootPostId: 'post-1', publishAt: '2026-11-07T08:30:00Z', action: 'schedule',
    })
  })

  it('carries the republish decision when it was asked for', async () => {
    const { impl, calls } = answeringFetch(200, { ok: true, data: { publishAtUtc: '2026-11-07T08:30:00Z' } })
    await rescheduleContent(impl, { rootPostId: 'post-1', publishAt: '2026-11-07T08:30:00Z', republish: true })
    expect(JSON.parse(calls[0]?.body ?? '{}')).toMatchObject({ republish: true })
  })

  it('submits the content, the channels, and the intent', async () => {
    const { impl, calls } = answeringFetch(200, { ok: true, data: { group: 'group-1' } })
    await submitContent(impl, {
      content: 'hello', integrationIds: ['channel-1', 'channel-2'], intent: 'schedule', publishAt: '2026-11-07T08:30:00Z',
    })
    expect(calls[0]?.url).toBe(`${API_PREFIX}/submit`)
    expect(JSON.parse(calls[0]?.body ?? '{}')).toMatchObject({
      content: 'hello', integrationIds: ['channel-1', 'channel-2'], intent: 'schedule',
    })
  })

  it('applies a channel action', async () => {
    const { impl, calls } = answeringFetch(200, { ok: true, data: { channel: { id: 'channel-1', state: 'DISABLED' } } })
    const result = await applyChannelAction(impl, 'channel-1', 'disable')
    expect(result.ok).toBe(true)
    expect(JSON.parse(calls[0]?.body ?? '{}')).toEqual({ channelId: 'channel-1', action: 'disable' })
  })
})

describe('outcomeOf / 结果映射', () => {
  it('passes success through', () => {
    expect(outcomeOf({ ok: true, value: 1 })).toEqual({ ok: true })
  })

  it('keeps the refusal sentence for the dialog to show verbatim', () => {
    expect(outcomeOf({ ok: false, error: { code: 'CONFLICT', message: '这一行已被别处改期' } }))
      .toEqual({ ok: false, code: 'CONFLICT', message: '这一行已被别处改期' })
  })
})
