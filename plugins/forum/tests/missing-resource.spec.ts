/**
 * A read that found nothing answers a refusal, not an empty success.
 *
 * `{ success: true }` with no `data` is the shape a handler produces when it returns `undefined`,
 * and it is indistinguishable from a page still loading or a field the client forgot to read. The
 * detail routes therefore refuse explicitly, and these tests pin that.
 *
 * 读到空时答一次拒绝，而不是一次空成功。
 *
 * `{ success: true }` 却没有 `data` 是处理器返回 `undefined` 时的形状，它与「页面还在加载」或「客户端忘了读某个
 * 字段」无法区分。因此详情路由显式拒绝，这些用例钉住这一点。
 */

import { describe, expect, it } from 'vitest'
import { ROUTE_TABLE, buildRoutes } from '../src/routes.ts'

/**
 * Build a service whose reads find nothing.
 * @returns the stub service.
 */
function emptyService(): Parameters<typeof buildRoutes>[0] {
  const nothing = async (): Promise<undefined> => undefined
  return {
    installed: async () => true,
    install: async () => 'u_admin',
    snapshot: async () => ({}),
    publicConfig: async () => ({}),
    catalog: nothing,
    topic: nothing,
    article: nothing,
    search: async () => [],
    inbox: nothing,
    overview: nothing,
    list: nothing,
    profile: nothing,
    updateProfile: nothing,
    run: nothing,
    account: nothing,
    attachments: nothing,
    providers: nothing,
    inboxWrite: nothing,
    publish: nothing,
    writeComment: nothing,
    acceptAnswer: nothing,
    articleList: nothing,
    articleWrite: nothing,
    manager: () => undefined,
  } as unknown as Parameters<typeof buildRoutes>[0]
}

/**
 * Invoke one route the way the pipeline does.
 * @param key - the route key.
 * @param id - the path parameter.
 * @returns what the handler answered.
 */
async function callRoute(key: string, id: string): Promise<unknown> {
  const routes = buildRoutes(emptyService())
  const entry = routes.find(candidate => candidate.key === key)
  expect(entry, `route ${key} must exist`).toBeDefined()
  return await entry!.handler({
    request: { query: {}, body: undefined, ip: '127.0.0.1', headers: new Headers() },
    params: { id },
    principal: null,
  } as never)
}

describe('a missing resource is refused', () => {
  it('refuses a topic that does not exist rather than answering empty', async () => {
    // 「成功但没有 data」让前端无法判断该显示空态还是重试；拒绝则是一个可以被判断的答复。
    // "Success with no data" leaves the front end unable to choose between an empty state and a
    // retry; a refusal is an answer it can act on.
    await expect(callRoute('topic.detail', 't-missing')).rejects.toThrow()
  })

  it('refuses an article that does not exist rather than answering empty', async () => {
    await expect(callRoute('article.detail', 'a-missing')).rejects.toThrow()
  })

  it('registers both detail routes as public reads', () => {
    // 详情是公开读取：未登录的访客也能看一条话题，这属于产品设计而不是遗漏。
    // Details are public reads: a guest may read a topic, which is a product decision rather
    // than an omission.
    const detail = ROUTE_TABLE.filter(route => route.key === 'topic.detail' || route.key === 'article.detail')
    expect(detail).toHaveLength(2)
    expect(detail.every(route => route.public)).toBe(true)
  })
})
