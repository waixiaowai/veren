/**
 * The service's registry metadata: the name it registers under, what it injects,
 * and the lifecycle hooks the Loader runs.
 *
 * Kept in its own module so the service class reads as a service rather than as a
 * declaration sheet, and so `forum-service.ts` never has to import Cordis's
 * `Service` sentinel symbols for anything but extending the base class.
 *
 * 服务的注册元数据：它注册用的名字、注入什么，以及 Loader 运行的生命周期钩子。
 *
 * 单独成模块，使服务类读起来像服务而不是声明表，也让 `service.ts` 除继承基类之外，永远不必为别的原因引入 Cordis 的
 * `Service` 记号。
 *
 * @module @veren/forum/meta
 */

/** The plugin's registered name, and the name of the Remote namespace it mounts. 插件注册名，也是它挂载的 Remote 命名空间名。 */
export const FORUM_PLUGIN_NAME = 'forum'

/**
 * Services this plugin hard-injects.
 *
 * The site's own modules communicate through plain constructor arguments, so
 * only host services genuinely predate the forum: the ORM connection and the
 * agent-person roster that owns every author identity. The inject key is
 * `agent-person` — the facade token the agent-person plugin exposes through
 * `ctx.reflect.provide`, and the key every other consumer (`app-host`, `im`,
 * `notebook`, `game-character`) waits on. Its internal service name
 * `agent-person-service` and its wire namespace are different strings for the
 * same registration. The forum never opens a second roster; nothing here is
 * probed at runtime.
 * 本插件硬注入的服务。站点自己的模块通过普通构造参数通信，因此真正先于论坛存在的只有宿主服务：拥有数据库连接的 ORM、
 * 以及拥有全部作者身份的智能体人名册。注入键是 `agent-person`——即 agent-person 插件经 `ctx.reflect.provide` 暴露的
 * 门面令牌，也是其它消费者（`app-host`、`im`、`notebook`、`game-character`）等待的同一个键。其内部服务名
 * `agent-person-service` 与 wire namespace 只是同一次注册的不同字符串。论坛绝不打开第二份名册；这里没有运行期探测。
 */
export const FORUM_INJECT: readonly string[] = ['verenOrm', 'agent-person']
