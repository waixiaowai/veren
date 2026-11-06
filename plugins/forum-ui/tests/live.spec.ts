/**
 * The panel's live actions, driven through a fake transport.
 *
 * Two behaviours are worth pinning, and neither is visible from the API client's own tests:
 * opening a topic must read *that* topic, and a reply must post and then re-read rather than
 * showing an optimistic guess.
 *
 * 面板的实时动作，用假传输驱动。
 *
 * 有两个行为值得钉住，而它们从 API 客户端自己的测试里都看不出来：打开话题必须读**那一条**话题，而回复必须提交后重读，
 * 而不是显示一个乐观猜测。
 */

import { describe, expect, it } from 'vitest'
import { replyAction } from '../src/client/live-reply.ts'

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
 * @returns the fetch implementation.
 */
function fetchLogging(calls: string[]): typeof fetch {
  return (async (input: RequestInfo | URL): Promise<Response> => {
    const path = String(input)
    calls.push(path)
    if (path.includes('/topic/t-1')) return json({ success: true, data: { topic: ROW, body: '正文', hideContent: '', comments: [] } })
    return json({ success: true, data: { commentId: 'm-1' } })
  }) as unknown as typeof fetch
}

/**
 * Wrap one value in the envelope the site answers with.
 * 把一个值包进站点答复的信封。
 * @param body - the data.
 * @returns the response.
 */
function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
}

describe('reply flow', () => {
  it('re-reads the topic after posting, instead of showing an optimistic guess', async () => {
    // 回复成功后必须重读话题：面板显示的应是服务端的答复（真实深度与编号），不是本地猜的一行。
    // After a successful reply the topic must be re-read: the panel shows the server's answer
    // (its real depth and id), not a locally guessed row.
    const calls: string[] = []
    const fetchImpl = fetchLogging(calls)
    const taken = await replyAction(fetchImpl, { kind: 'topic', id: 't-1', detail: undefined }, () => undefined, () => undefined)('正文')
    expect(taken).toBe(true)
    expect(calls.filter(path => path.includes('/comment/create'))).toHaveLength(1)
    expect(calls.at(-1)).toContain('/topic/t-1')
  })

  it('keeps the refusal the server gave, so the composer can show it', async () => {
    // `fetch` 只在网络层失败时抛错：401 是「成功的响应」。不检查状态的话，一条没发出去的回复会静默消失。
    // `fetch` throws only for network failures: a 401 is a successful response. Without checking
    // the status, a reply that never went out vanishes silently.
    const refusals: (string | undefined)[] = []
    const refusal = new Response(JSON.stringify({ success: false, data: null, message: '请先登录', errorCode: 1 }), { status: 401 })
    const fetchImpl = (async () => refusal.clone()) as unknown as typeof fetch
    const action = replyAction(fetchImpl, { kind: 'topic', id: 't-1', detail: undefined }, () => undefined, text => { refusals.push(text) })
    await action('正文')
    // 第一次是清空错误、第二次是报错原因；面板显示的是最后一次。
    // The first clears the error and the second states the reason; the panel shows the last.
    expect(refusals.at(-1)).toBe('请先登录')
  })

  it('posts a reply to a comment with that comment as the target', async () => {
    // 回复一条评论时，请求体必须指名那条评论；否则服务端无从知道该把它放到哪一层。
    // A reply that answers a comment has to name it, or the server cannot know which level
    // it belongs at.
    let body: unknown
    const fetchImpl = (async (_input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      if (String(init?.body ?? '').includes('content')) body = JSON.parse(String(init?.body ?? '{}'))
      return json({ success: true, data: { commentId: 'm-1' } })
    }) as unknown as typeof fetch
    await replyAction(fetchImpl, { kind: 'topic', id: 't-1', detail: undefined }, () => undefined, () => undefined)('正文', 'm-0')
    expect(body).toMatchObject({ targetKind: 'comment', targetId: 'm-0', postId: 't-1', content: '正文' })
  })

  it('answers false when the screen is not a topic', async () => {
    // 流上没有回复动作：按钮不存在时回调也不该假装成功。
    // There is no reply action on the feed: the callback must not pretend to succeed when
    // the button does not exist.
    const taken = await replyAction(fetchLogging([]), { kind: 'feed' }, () => undefined, () => undefined)('正文')
    expect(taken).toBe(false)
  })
})
