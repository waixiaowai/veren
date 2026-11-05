/**
 * The forum plugin entry: the one module the Loader loads, and the only place the
 * sixteen `@veren/forum-*` packages meet.
 *
 * A `Plugin.Object` rather than a class export, because this entry has to do three
 * things a constructor cannot: register the service, register the HTTP surface and
 * mount the Remote namespace the Web panel reads — each through its own
 * `ctx.effect` so unloading disposes them in reverse.
 *
 * 论坛插件入口：Loader 加载的唯一模块，也是十六个 `@veren/forum-*` 包相遇的唯一地点。
 *
 * 用 `Plugin.Object` 而不是类导出，因为本入口要做三件构造函数做不到的事：注册服务、注册 HTTP 面、挂载 Web 面板读取的
 * Remote 命名空间——各自经自己的 `ctx.effect`，因此卸载时逆序销毁。
 *
 * @module @veren/forum
 */

import type { Context } from '@deepseek-ai/cordis'
import { Config as ForumPluginConfig, type ForumConfig } from './config.ts'
import { FORUM_PLUGIN_NAME } from './meta.ts'
import { ForumService } from './service.ts'

/** The plugin's configuration schema, re-exported for the Loader. 插件配置 schema，再导出给 Loader。 */
export const Config = ForumPluginConfig

/**
 * The plugin name the Loader registers.
 * @returns the name.
 */
export const name = FORUM_PLUGIN_NAME

/**
 * Apply the plugin.
 *
 * The service is registered first because everything else needs it; the HTTP面 and
 * the Remote namespace follow in their own effects, so a failure in either leaves
 * the service running rather than tearing the whole plugin down.
 * 应用插件。服务先注册，因为其余一切都需要它；HTTP 面与 Remote 命名空间随后在各自的 effect 里，因此任意一者失败都
 * 留下运行中的服务，而不是把整个插件拆掉。
 * @param ctx - the owning context.
 * @param config - the validated plugin configuration.
 */
export function apply(ctx: Context, config: ForumConfig): void {
  ctx.plugin(ForumService, config)
}
