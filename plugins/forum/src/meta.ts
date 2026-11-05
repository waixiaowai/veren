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
 * Deliberately short. The site's own modules communicate through plain constructor
 * arguments, not through Cordis, so the only things injected are the two host
 * services that genuinely predate the forum: the ORM service that owns the
 * database connection, and (through it) the authentication framework the account
 * module adapts. Nothing here is probed at runtime.
 * 本插件硬注入的服务。刻意很短：站点自己的模块通过普通构造参数通信而不是通过 Cordis，因此注入的只有两个真正先于
 * 论坛存在的宿主服务：拥有数据库连接的 ORM 服务，以及（经由它）账号模块所适配的认证框架。这里没有一项是在运行期
 * 探测的。
 */
export const FORUM_INJECT: readonly string[] = ['verenOrm']
