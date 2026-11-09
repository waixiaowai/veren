/**
 * The forum client's one identity channel: every request names its page session.
 *
 * The server resolves the agent-person binding from `x-forum-session-id` and
 * refuses a write that has none with code 1005. A wrapper that dropped the
 * header would make every write look unbound, so this is a wire-contract spec,
 * not a UI convenience.
 *
 * 论坛客户端唯一的身份通道：每个请求都指名自己的页面会话。服务端由 `x-forum-session-id` 解析智能体人绑定，
 * 缺失时以码 1005 拒绝写入。包装若丢掉这个头，所有写入都会看起来「未绑定」，因此这是线上契约测试而不是 UI 便利。
 */

import { describe, expect, it, vi } from 'vitest'
import { FORUM_SESSION_HEADER, withSessionHeader } from '../src/client/index.tsx'

/** Capture the init a wrapped fetch passes through. 捕获包装后的 fetch 透传的 init。 */
function capture(): { readonly impl: typeof fetch, readonly seen: () => RequestInit | undefined } {
  let last: RequestInit | undefined
  const impl = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    last = init
    return new Response('{}', { status: 200 })
  }) as unknown as typeof fetch
  return { impl, seen: () => last }
}

describe('withSessionHeader', () => {
  it('adds the session header to a request that had no headers', async () => {
    const { impl, seen } = capture()
    await withSessionHeader(impl, 'session-1')('/forum/api/topic/topics')
    expect(new Headers(seen()?.headers).get(FORUM_SESSION_HEADER)).toBe('session-1')
  })

  it('keeps the caller\'s existing headers', async () => {
    const { impl, seen } = capture()
    await withSessionHeader(impl, 'session-1')('/forum/api/topic/create', {
      method: 'POST', headers: { 'content-type': 'application/json' },
    })
    const headers = new Headers(seen()?.headers)
    expect(headers.get('content-type')).toBe('application/json')
    expect(headers.get(FORUM_SESSION_HEADER)).toBe('session-1')
    expect(seen()?.method).toBe('POST')
  })

  it('sends an empty header when no session is bound, so the server answers 1005', async () => {
    const { impl, seen } = capture()
    await withSessionHeader(impl, '')('/forum/api/topic/create', { method: 'POST' })
    expect(new Headers(seen()?.headers).get(FORUM_SESSION_HEADER)).toBe('')
  })
})
