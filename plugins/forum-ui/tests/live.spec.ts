/**
 * The panel's live feed, driven through a fake transport.
 *
 * Two behaviours are worth pinning, and neither is visible from the API client's own tests:
 * opening a topic must read *that* topic, and a reply must post and then re-read rather than
 * showing an optimistic guess.
 *
 * 面板的实时流，用假传输驱动。
 *
 * 两个行为值得钉住，而它们从 API 客户端自己的测试里都看不出来：打开话题必须读**那一条**话题，回复必须提交后重读，
 * 而不是显示一个乐观猜测。
 */

import { describe, expect, it } from 'vitest'

/** One topic row as the feed endpoint answers it. 流端点答复的一条话题行。 */
const ROW = {
  id: 't-1',
  title: '第一条',
  author: 'u_admin',
  replyCount: 0,
  viewCount: 3,
  pinned: false,
  tags: [],
  kind: 'topic',
  qaStatus: 'unsolved',
  bounty: 0,
  createdAt: 1,
}

/**
 * A fetch that answers the two reads and the one write the feed performs.
 * 一个答复流会执行的两读一写的 fetch。
 * @param calls - the log the assertions read.
 * @returns the fake fetch.
 */
function fakeFetch(calls: { readonly url: string, readonly method: string, readonly body?: string }[]): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, method: init?.method ?? 'GET', ...init?.body === undefined ? {} : { body: String(init.body) } })
    if (url.includes('/topic/topics')) {
      return new Response(JSON.stringify({ success: true, data: { topics: [ROW] }, errorCode: 0 }), { status: 200 })
    }
    if (url.includes('/comment/create')) {
      return new Response(JSON.stringify({ success: true, data: { commentId: 'c-1' }, errorCode: 0 }), { status: 200 })
    }
    return new Response(JSON.stringify({
      success: true,
      data: { topic: ROW, body: '正文', hideContent: '', comments: [] },
      errorCode: 0,
    }), { status: 200 })
  }) as unknown as typeof fetch
}

describe('live feed reads the site\'s own routes', () => {
  it('reads the feed from the topic list route', async () => {
    const calls: { url: string, method: string, body?: string }[] = []
    const mod = await import('../src/client/api.ts')
    const items = await mod.fetchFeed({ fetchImpl: fakeFetch(calls) })
    expect(items.map(item => item.id)).toEqual(['t-1'])
    expect(calls[0]?.url).toContain('/forum/api/topic/topics')
  })

  it('reads one topic by its own id, not the list', async () => {
    // 打开详情时若仍打列表路由，面板会显示「第一条的详情」而对任何话题都如此——一个只在多条数据时才暴露的缺陷。
    // Reading the list route when opening a detail would show "the first topic's detail" for
    // every topic — a defect that only surfaces once there are several rows.
    const calls: { url: string, method: string, body?: string }[] = []
    const mod = await import('../src/client/api-topic.ts')
    const detail = await mod.fetchTopic('t-42', { fetchImpl: fakeFetch(calls) })
    expect(calls[0]?.url).toContain('/forum/api/topic/t-42')
    expect(detail?.topic.id).toBe('t-1')
  })

  it('normalises a missing topic to undefined rather than null', async () => {
    // 服务端用 `null` 表示不存在；对外只承认一种「不存在」，调用方就不必同时处理两种空值。
    // The server answers `null` for absence; admitting only one absence means no caller handles
    // two kinds of empty.
    const empty = (async () => new Response(JSON.stringify({ success: true, data: null, errorCode: 0 }), { status: 200 })) as unknown as typeof fetch
    const mod = await import('../src/client/api-topic.ts')
    expect(await mod.fetchTopic('t-missing', { fetchImpl: empty })).toBeUndefined()
  })
})

describe('four states are distinguishable', () => {
  /**
   * A fetch that answers one status with one envelope.
   * @param status - the HTTP status.
   * @param envelope - the body, or `undefined` for a network failure.
   * @returns the fake fetch.
   */
  function answering(status: number, envelope?: unknown): typeof fetch {
    return (async () => {
      if (envelope === undefined) throw new TypeError('fetch failed')
      return new Response(JSON.stringify(envelope), { status })
    }) as unknown as typeof fetch
  }

  it('reports no session as notLogin rather than as an empty site', async () => {
    // 访客与「站点没有内容」是两件事：前者需要登录引导，后者需要一句「还没有内容」。压缩成同一个空列表，
    // 访客会以为自己看到了一个空社区。
    // A guest and "the site has no content" are different: one needs a login prompt, the other
    // needs "no content yet". Collapsing both into an empty list shows a guest an empty community.
    const mod = await import('../src/client/api.ts')
    const result = await mod.fetchFeedResult({ fetchImpl: answering(401, { success: false, data: null, message: '请先登录', errorCode: 1 }) })
    expect(result.ok).toBe(false)
    expect(result.ok ? undefined : result.failure).toBe('notLogin')
  })

  it('reports a permission refusal as noPermission, not as an outage', async () => {
    // 无权限不是故障：告诉成员「稍后重试」会让他永远重试下去。
    // A permission refusal is not an outage: telling a member to retry later makes them retry
    // forever.
    const mod = await import('../src/client/api.ts')
    const result = await mod.fetchFeedResult({ fetchImpl: answering(200, { success: false, data: null, message: '没有操作权限', errorCode: 2 }) })
    expect(result.ok ? undefined : result.failure).toBe('noPermission')
  })

  it('reports an unreachable site as network', async () => {
    const mod = await import('../src/client/api.ts')
    const result = await mod.fetchFeedResult({ fetchImpl: answering(0) })
    expect(result.ok ? undefined : result.failure).toBe('network')
  })

  it('reports an empty site as data, not as a failure', async () => {
    // 空是成功的一端：没有话题的站点是正常的，不是错误。
    // Empty is the successful end: a site with no topics is normal, not an error.
    const mod = await import('../src/client/api.ts')
    const result = await mod.fetchFeedResult({ fetchImpl: answering(200, { success: true, data: { topics: [] }, message: '', errorCode: 0 }) })
    expect(result.ok).toBe(true)
    expect(result.ok ? result.data.topics.length : -1).toBe(0)
    expect(result.ok ? result.data.hasMore : true).toBe(false)
  })
})

describe('a failed write speaks', () => {
  it('shows the server message when a reply is refused', async () => {
    // `fetch` 只在网络层失败时抛错：401 是「成功的响应」。不检查状态的话，一条没发出去的回复会静默消失。
    // `fetch` throws only for network failures: a 401 is a successful response. Without checking
    // the status, a reply that never went out vanishes silently.
    const mod = await import('../src/client/live.ts')
    const refusals: (string | undefined)[] = []
    const refusal = new Response(JSON.stringify({ success: false, data: null, message: '请先登录', errorCode: 1 }), { status: 401 })
    const fetchImpl = (async () => refusal.clone()) as unknown as typeof fetch
    const action = mod.replyAction(fetchImpl, { kind: 'topic', id: 't-1', detail: undefined }, () => undefined, text => { refusals.push(text) })
    await action('正文')
    // 第一次是清空错误、第二次是报错原因；面板显示的是最后一次。
    // The first clears the error and the second states the reason; the panel shows the last.
    expect(refusals.at(-1)).toBe('请先登录')
  })
})

describe('a reply names what it answers', () => {
  it('posts a reply to a comment with that comment as the target', async () => {
    // 回复一条评论时，请求体必须指名那条评论；否则服务端无从知道该把它放到哪一层。
    // A reply that answers a comment has to name it, or the server cannot know which level
    // it belongs at.
    const calls: { url: string, method: string, body?: string }[] = []
    const mod = await import('../src/client/live.ts')
    const action = mod.replyAction(fakeFetch(calls), { kind: 'topic', id: 't-1', detail: undefined }, () => undefined, () => undefined)
    await action('正文', 'c-9')
    const posted = calls.find(call => call.url.includes('/comment/create'))
    expect(posted?.method).toBe('POST')
    expect(JSON.parse(posted?.body ?? '{}')).toEqual({
      targetKind: 'comment',
      targetId: 'c-9',
      postId: 't-1',
      content: '正文',
    })
  })

  it('posts a reply to the topic itself when no comment is named', async () => {
    const calls: { url: string, method: string, body?: string }[] = []
    const mod = await import('../src/client/live.ts')
    const action = mod.replyAction(fakeFetch(calls), { kind: 'topic', id: 't-1', detail: undefined }, () => undefined, () => undefined)
    await action('正文')
    const posted = calls.find(call => call.url.includes('/comment/create'))
    expect(JSON.parse(posted?.body ?? '{}')).toEqual({
      targetKind: 'topic',
      targetId: 't-1',
      postId: 't-1',
      content: '正文',
    })
  })

  it('re-reads the topic after a reply, so the panel shows the server’s tree', async () => {
    // 追加一行乐观数据会让面板显示一个服务端并未认可的层级；重读才能拿到服务端排好的楼。
    // Appending an optimistic row would show a level the server never accepted; re-reading is
    // what brings back the tree the server assembled.
    const calls: { url: string, method: string, body?: string }[] = []
    const mod = await import('../src/client/live.ts')
    const action = mod.replyAction(fakeFetch(calls), { kind: 'topic', id: 't-1', detail: undefined }, () => undefined, () => undefined)
    await action('正文', 'c-9')
    expect(calls.some(call => call.url.includes('/forum/api/topic/t-1'))).toBe(true)
  })

  it('answers that the reply did not go out when the server refuses it', async () => {
    // 写失败了要说没写成：输入框据此保留草稿，而不是把读者写下的字清掉。
    // A write that failed has to say so: the composer keeps the draft instead of clearing
    // the words the reader typed.
    const refusal = new Response(JSON.stringify({ success: false, data: null, message: '请先登录', errorCode: 1 }), { status: 401 })
    const fetchImpl = (async () => refusal.clone()) as unknown as typeof fetch
    const mod = await import('../src/client/live.ts')
    const action = mod.replyAction(fetchImpl, { kind: 'topic', id: 't-1', detail: undefined }, () => undefined, () => undefined)
    expect(await action('正文', 'c-9')).toBe(false)
  })
})
