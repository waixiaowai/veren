/**
 * 真实宿主装配测试：在真 Cordis 上下文里激活本插件（真实的 app-registry /
 * page-registry / task-center / storageDomain 服务），断言应用与页面注册、
 * 存储域打开、以及卸载时逆序清理无残留。
 * Real-host composition test: activates this plugin inside a real Cordis
 * context (the real app-registry / page-registry / task-center /
 * storageDomain services) and asserts the app and page registrations, the
 * opened storage domain, and a clean reverse teardown.
 * @module @veren/postiz/tests/composition.spec
 */
import { afterEach, describe, expect, it } from 'vitest'
import { mountAppHost, type AppHost } from '@veren/test-support'
import * as postiz from '../src/index.ts'
import { APP_DEFINITION } from '../src/app.ts'
import { requireRuntime } from '../src/pages.ts'
import { POSTIZ_DOMAIN_NAME } from '../src/store/schema.ts'

/** 已装配的宿主（每个用例一个，测后逆序拆除）/ the mounted host (one per case, torn down reversed) */
let host: AppHost | undefined

afterEach(async () => {
  await host?.dispose()
  host = undefined
})

describe('postiz composition on a real host', () => {
  it('activates: registers the app, both pages and opens its storage domain', async () => {
    host = await mountAppHost({ taskCenter: true })
    const fiber = await host.ctx.plugin(postiz)
    const catalog = host.ctx.apps.catalog()
    const record = catalog.find((entry) => entry.definition.id === APP_DEFINITION.id)
    expect(record).toBeDefined()
    expect(record?.state).toBe('active')
    expect(record?.toolPrefix).toBe('postiz')
    const pages = record?.pages
    expect(pages?.has('calendar')).toBe(true)
    expect(pages?.has('post')).toBe(true)
    expect(pages?.get('calendar')?.url).toBe('/apps/postiz/calendar')
    expect(pages?.get('post')?.url).toBe('/apps/postiz/post/:postId')
    /** 设计稿 pages.md 的页面清单：指标、媒体、设置、预览、账单、智能体都在册 */
    for (const [name, url] of [
      ['analytics', '/apps/postiz/analytics'],
      ['media', '/apps/postiz/media'],
      ['settings', '/apps/postiz/settings'],
      ['preview', '/apps/postiz/preview/:postId'],
      ['billing', '/apps/postiz/billing'],
      ['agent', '/apps/postiz/agent'],
    ] as const) {
      expect(pages?.has(name), name).toBe(true)
      expect(pages?.get(name)?.url, name).toBe(url)
    }
    expect(host.ctx.storageDomain.get(POSTIZ_DOMAIN_NAME)).toBeDefined()
    await fiber.dispose()
  })

  it('binds exactly the thirty-eight model tools under the app prefix', async () => {
    host = await mountAppHost({ taskCenter: true })
    const fiber = await host.ctx.plugin(postiz)
    /** 工具矩阵在装配期绑定（页面渲染时逐条挂进会话作用域）；这里断言绑定的那份 */
    const names = requireRuntime().tools.map((tool) => tool.name).sort()
    expect(names).toEqual([
      'postiz__add_comment',
      'postiz__channel_action',
      'postiz__channel_analytics',
      'postiz__create_api_key',
      'postiz__connect_channel',
      'postiz__delete_post',
      'postiz__delete_webhook',
      'postiz__finish_channel_connect',
      'postiz__delete_autopost_rule',
      'postiz__list_api_keys',
      'postiz__list_autopost_rules',
      'postiz__ingest_media',
      'postiz__draft_week',
      'postiz__generate_content',
      'postiz__invite_member',
      'postiz__list_channels',
      'postiz__list_comments',
      'postiz__list_members',
      'postiz__list_media',
      'postiz__list_mail_outbox',
      'postiz__list_posts',
      'postiz__list_webhooks',
      'postiz__media_status',
      'postiz__post_detail',
      'postiz__renew_channels',
      'postiz__run_autopost_rule',
      'postiz__revoke_api_key',
      'postiz__resend_mail',
      'postiz__resolve_comment',
      'postiz__reschedule_post',
      'postiz__set_autopost_rule',
      'postiz__set_mail_preference',
      'postiz__set_member_state',
      'postiz__set_webhook',
      'postiz__submit_post',
      'postiz__suggest_slot',
      'postiz__upload_ticket',
      'postiz__delete_media',
    ].sort())
    await fiber.dispose()
  })

  it('unloads without leftovers (app and pages withdrawn, no dangling services)', async () => {
    host = await mountAppHost({ taskCenter: true })
    const fiber = await host.ctx.plugin(postiz)
    const before = host.ctx.apps.catalog().length
    await fiber.dispose()
    const after = host.ctx.apps.catalog()
    expect(after.length).toBe(before - 1)
    expect(after.some((entry) => entry.definition.id === APP_DEFINITION.id)).toBe(false)
  })
})
