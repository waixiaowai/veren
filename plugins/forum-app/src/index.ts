/**
 * @veren/forum-app plugin entry: the forum as a first-class application.
 *
 * The host package (`@veren/forum`) owns the rules and the database; this package
 * owns only the *presentation* of those rules as pages inside this host's
 * application framework. Registration is a single effect that rolls back finished
 * steps on failure, so a half-registered application never survives an error.
 *
 * @veren/forum-app 插件入口：把论坛注册成一流应用。
 *
 * 宿主包（`@veren/forum`）拥有规则与数据库；本包只拥有把这些规则**呈现**为本宿主应用框架内的页面。注册是一个
 * effect，失败时回滚已完成的步骤，因此半注册的应用绝不会在错误后存活。
 *
 * @module @veren/forum-app
 */

import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type { AppId } from '@veren/app-registry'
import type {} from '@veren/app-registry'
import type {} from '@veren/forum'
import { FORUM_APP_DEFINITION, FORUM_APP_ID, FORUM_ENTRY_KEY } from './catalog.ts'
import { ALL_PAGES } from './pages.ts'
import { bindForumFace } from './runtime.ts'

/** Re-exported so the bundle's metadata tests can pin the definition without reaching into internals. 再导出，使组合包的元数据测试能钉住定义而不必深入内部。 */
export { FORUM_APP_DEFINITION, FORUM_APP_ID, FORUM_ENTRY_KEY } from './catalog.ts'
export { FORUM_PAGES } from './catalog.ts'

/** The plugin's registered name. 插件注册名。 */
export const name = 'forumApp'

/** The plugin's configuration; the application layer has no switches of its own yet. 插件配置；应用层自身暂无开关。 */
export interface Config {
  /** Reserved for future application-layer switches. 预留的应用层开关。 */
  readonly reserved?: boolean
}

/** The configuration schema. 配置 schema。 */
export const Config: z<Config> = z.object({
  reserved: z.boolean().default(false),
})

/**
 * Services this plugin hard-injects.
 *
 * The application framework and the forum service are both required: this plugin
 * *is* the application layer, and without the host service there is nothing to
 * present. Nothing is probed at runtime.
 * 本插件硬注入的服务。应用框架与论坛服务都是必需的：本插件**就是**应用层，而没有宿主服务就没有东西可呈现。运行期不
 * 探测任何东西。
 */
export const inject = ['apps', 'forum']

/** Services this plugin provides; it provides none of its own. 本插件提供的服务；它本身不提供。 */
export const provide: readonly string[] = []

/**
 * Apply the plugin.
 *
 * The face is bound first because every page body reads it; the application
 * definition comes next, then its pages in catalogue order. A later failure rolls
 * the earlier steps back, so the app never appears in the catalogue without the
 * pages it promises.
 * 先绑定服务面，因为每个页面正文都读它；然后是应用定义，再按目录顺序登记页面。后续失败会回滚先前的步骤，因此应用绝不
 * 会出现在目录里却缺少它承诺的页面。
 * @param ctx - the owning context.
 */
export function apply(ctx: Context): void {
  ctx.effect(() => {
    const disposers: (() => void)[] = []
    try {
      bindForumFace(faceOf(ctx))
      disposers.push(ctx.apps.register(FORUM_APP_DEFINITION, ctx))
      const pages = ctx.apps.pages(FORUM_APP_ID as AppId, ctx)
      for (const entry of ALL_PAGES) {
        disposers.push(pages.register(entry.body, entry.meta))
      }
    } catch (error: unknown) {
      for (const dispose of disposers.reverse()) dispose()
      throw error
    }
    return () => { for (const dispose of disposers.reverse()) dispose() }
  }, 'forum-app:registration')
}

/**
 * Build the face the page bodies read from the host service.
 *
 * Every method forwards to the service; the page layer adds no rule of its own, so a
 * page can never disagree with the API about what a member may do.
 * 从宿主服务构建页面正文读取的面。每个方法都转发给服务；页面层不添加自己的规则，因此页面永远不会与接口在「成员能做什么」
 * 上产生分歧。
 * @param ctx - the owning context, carrying the forum service.
 * @returns the page face.
 */
function faceOf(ctx: Context): Parameters<typeof bindForumFace>[0] {
  const forum = ctx.forum
  return {
    publicConfig: () => forum.publicConfig(),
    catalog: query => forum.catalog(query),
    topic: id => forum.topic(id),
    article: id => forum.article(id),
    search: keyword => forum.search(keyword),
    inbox: memberId => forum.inbox(memberId),
    overview: () => forum.overview(),
    list: (resource, page) => forum.list(resource, page),
  }
}
