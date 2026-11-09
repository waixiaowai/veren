/**
 * The test-case create route must forward the executable `assertions` from the HTTP body:
 * the character command, the domain parser and the runner all accept them, so a dropped
 * field here would make every case created over HTTP a manual needs-review case. Both the
 * array form and the JSON-string form of the body are covered, together with the absence
 * that must stay a manual case.
 *
 * 创建测试案例的路由必须把 HTTP body 里的可执行 `assertions` 转发进命令：角色命令、domain 解析器与运行器都接受
 * 它们，因此这里丢字段会让经 HTTP 创建的案例全部变成人工复核案例。测试覆盖数组与 JSON 字符串两种形态，以及缺失
 * 时必须保持人工案例。
 *
 * @module @veren/game-character/tests/testcase-route
 */

import { describe, expect, it } from 'vitest'
import type { GameCharacterService } from '../src/service.ts'
import { PLUGIN_ROUTES } from '../src/routes-plugin.ts'
import type { RequestView, Route } from '../src/routes.ts'
import { createTestCase } from '../src/plugin-testcases.ts'
import { PluginTestCaseSchema } from '../src/entities.ts'
import { bootPlugin, pluginEntry, publishPlugin, type PluginFixture } from './plugin-fixture.ts'

/** The route under test: POST /testcases. 受测路由：POST /testcases。 */
function testCaseRoute(): Route {
  const route = PLUGIN_ROUTES.find(candidate => candidate.method === 'POST' && candidate.pattern === '/testcases')
  if (route === undefined) throw new Error('the POST /testcases route is missing')
  return route
}

/** Build the service surface the route handler calls, backed by the real command. 搭出路由处理函数调用的服务面，底层接真实命令。 */
function serviceOf(fixture: PluginFixture): GameCharacterService {
  const now = Date.now
  return {
    plugins: {
      createTestCase: async (actor: string, input: Parameters<typeof createTestCase>[2], requestId: string) =>
        await createTestCase({ writer: fixture.writer, now, newId: prefix => `${prefix}_${String(Date.now())}` }, actor, input, requestId),
    },
  } as unknown as GameCharacterService
}

/** Build one request as the route pipeline hands it to a handler. 构造一次路由管线交给处理函数的请求。 */
function requestOf(body: Readonly<Record<string, unknown>>): RequestView {
  return {
    method: 'POST', params: {}, body, query: new URLSearchParams(),
    principal: { source: 'browser', personId: 'author', canActForAny: false },
  }
}

/** Read one stored case row by offer and version. 按商品与版本读一行已存案例。 */
async function storedCase(fixture: PluginFixture, version: string) {
  const rows = await fixture.source.manager.getRepository(PluginTestCaseSchema).findBy({ offer_name: 'demo/plugin', version })
  const row = rows[0]
  if (row === undefined) throw new Error(`no stored test case for version ${version}`)
  return row
}

describe('test-case create route forwards assertions', () => {
  it('stores an executable array assertion with manual=0', async () => {
    const fixture = await bootPlugin([pluginEntry('demo/plugin')])
    try {
      await publishPlugin(fixture, 'demo/plugin', 'author')
      const route = testCaseRoute()
      const input = {
        offer: 'demo/plugin', version: '1.0.0', steps: 'write the note', expected: 'the note exists',
        requestId: 'case:array', assertions: [{ kind: 'file', path: 'note.md', expect: { contains: '# ' } }],
      }
      const created = await route.handle(serviceOf(fixture), requestOf(input)) as { manual: boolean; status: string }
      expect(created.manual).toBe(false)
      expect(created.status).toBe('draft')
      const row = await storedCase(fixture, '1.0.0')
      expect(row.assertions_json).not.toBe('')
      expect(row.assertions_json).not.toBe('[]')
      expect(Number(row.manual)).toBe(0)
    } finally {
      await fixture.dispose()
    }
  })

  it('accepts a JSON-string body and still stores a machine-checkable assertion', async () => {
    const fixture = await bootPlugin([pluginEntry('demo/plugin')])
    try {
      await publishPlugin(fixture, 'demo/plugin', 'author')
      const route = testCaseRoute()
      const created = await route.handle(serviceOf(fixture), requestOf({
        offer: 'demo/plugin', version: '1.0.0', steps: 'write the note', expected: 'the note exists',
        requestId: 'case:string',
        assertions: JSON.stringify([{ kind: 'host-fact', fact: 'dispatched', field: 'status', expect: { equals: 'ok' } }]),
      })) as { manual: boolean; status: string }
      expect(created.manual).toBe(false)
      expect(created.status).toBe('draft')
      expect((await storedCase(fixture, '1.0.0')).assertions_json).toContain('host-fact')
    } finally {
      await fixture.dispose()
    }
  })

  it('keeps a case without assertions as a manual needs-review case', async () => {
    const fixture = await bootPlugin([pluginEntry('demo/plugin')])
    try {
      await publishPlugin(fixture, 'demo/plugin', 'author')
      const route = testCaseRoute()
      const created = await route.handle(serviceOf(fixture), requestOf({
        offer: 'demo/plugin', version: '1.0.0', steps: 'write the note', expected: 'the note exists', requestId: 'case:none',
      })) as { manual: boolean; status: string }
      expect(created.manual).toBe(true)
      expect(created.status).toBe('needs-review')
      const row = await storedCase(fixture, '1.0.0')
      expect(Number(row.manual)).toBe(1)
    } finally {
      await fixture.dispose()
    }
  })
})
