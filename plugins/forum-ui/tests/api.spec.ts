/**
 * The browser's data seam, tested against a fake transport.
 *
 * Every case here is a real world the panel meets: the site answers, the site is
 * refused, the site is not a JSON API, the request is aborted mid-flight. The rule
 * being pinned is the module's whole contract — **no throw ever reaches React**,
 * because a panel that throws takes the host shell down with it.
 *
 * 浏览器数据接缝，用假传输测试。
 *
 * 这里的每个场景都是面板真会遇到的世界：站点回答、站点拒绝、站点不是 JSON API、请求在途中被中断。被钉住的规则是本模块的
 * 全部契约——**绝不让异常进入 React**，因为抛错的面板会拽倒宿主外壳。
 */

import { describe, expect, it, vi } from 'vitest'
import { API_PREFIX, fetchFeed, fetchInbox } from '../src/client/api.ts'
import { fetchTopic } from '../src/client/api-topic.ts'

/**
 * A fetch that answers with one JSON body.
 * @param body - the response body.
 * @param init - the status to answer with.
 * @returns a stand-in fetch.
 */
function jsonFetch(body: unknown, init: { status?: number } = {}): typeof fetch {
  return (async () => new Response(JSON.stringify(body), { status: init.status ?? 200 })) as unknown as typeof fetch
}

/**
 * A fetch that always rejects, as a dead network does.
 * @returns a stand-in fetch.
 */
function deadFetch(): typeof fetch {
  return (async () => { throw new TypeError('Failed to fetch') }) as unknown as typeof fetch
}

describe('envelope reading', () => {
  it('reads the data a successful envelope carries', async () => {
    const rows = await fetchFeed({
      fetchImpl: jsonFetch({ success: true, data: { topics: [{ id: 't-1', title: '标题' }] }, message: '', errorCode: 0 }),
    })
    expect(rows).toHaveLength(1)
    expect(rows[0]?.id).toBe('t-1')
  })

  it('reads an install gate as no content rather than as content', async () => {
    // 428 是设计的安装闸门：站点还没装好。对面板而言这与「没有内容」同义，而不是错误。
    // 428 is the design's install gate: the site is not installed yet. To a panel that
    // means "no content", not an error.
    const rows = await fetchFeed({ fetchImpl: jsonFetch({ success: false, data: null, message: '未安装', errorCode: -1 }, { status: 428 }) })
    expect(rows).toEqual([])
  })

  it('treats a refused envelope as no content', async () => {
    const rows = await fetchFeed({ fetchImpl: jsonFetch({ success: false, data: null, message: '拒绝', errorCode: 1001 }) })
    expect(rows).toEqual([])
  })

  it('survives a dead network without throwing', async () => {
    await expect(fetchFeed({ fetchImpl: deadFetch() })).resolves.toEqual([])
  })

  it('survives a body that is not JSON without throwing', async () => {
    const notJson = (async () => new Response('<html>not json</html>', { status: 200 })) as unknown as typeof fetch
    await expect(fetchFeed({ fetchImpl: notJson })).resolves.toEqual([])
  })

  it('survives an aborted request without throwing', async () => {
    const controller = new AbortController()
    controller.abort()
    const aborting = (async () => { throw new DOMException('aborted', 'AbortError') }) as unknown as typeof fetch
    await expect(fetchFeed({ fetchImpl: aborting, signal: controller.signal })).resolves.toEqual([])
  })
})

describe('endpoints', () => {
  it('asks the path the server really serves, not an invented one', async () => {
    const seen: string[] = []
    const spy = (async (input: string) => {
      seen.push(String(input))
      return new Response(JSON.stringify({ success: true, data: { topics: [] } }), { status: 200 })
    }) as unknown as typeof fetch
    await fetchFeed({ fetchImpl: spy })
    expect(seen[0]).toBe(`${API_PREFIX}/topic/topics`)
  })

  it('encodes a topic id, so an id with a slash cannot escape its route', async () => {
    const seen: string[] = []
    const spy = (async (input: string) => {
      seen.push(String(input))
      return new Response(JSON.stringify({ success: true, data: null }), { status: 200 })
    }) as unknown as typeof fetch
    await fetchTopic('a/b', { fetchImpl: spy })
    expect(seen[0]).toBe(`${API_PREFIX}/topic/a%2Fb`)
  })

  it('answers an empty inbox for a caller with no session', async () => {
    await expect(fetchInbox({ fetchImpl: jsonFetch({ success: false, data: null, message: '401', errorCode: 1 }, { status: 401 }) }))
      .resolves.toEqual({ unread: 0, messages: [] })
  })

  it('answers undefined for a topic the site does not have', async () => {
    const rows = await fetchTopic('missing', { fetchImpl: jsonFetch({ success: true, data: null, message: '', errorCode: 0 }) })
    expect(rows).toBeUndefined()
  })
})

describe('transport discipline', () => {
  it('never calls fetch more than once per read, so a panel cannot hammer the site', async () => {
    const spy = vi.fn(async () => new Response(JSON.stringify({ success: true, data: { topics: [] } }), { status: 200 }))
    await fetchFeed({ fetchImpl: spy as unknown as typeof fetch })
    expect(spy).toHaveBeenCalledTimes(1)
  })
})
