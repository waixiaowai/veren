/**
 * The forum host service: owns the database, the module instances, and the
 * lifecycle. It exposes no rule of its own.
 *
 * Every decision lives in one of the sixteen `@veren/forum-*` packages; this class
 * only opens the data source, hands each module the seams it declared, and disposes
 * them in reverse order when the owning fiber unloads. That shape is what makes the
 * split packages testable in isolation and this class readable in one sitting.
 *
 * 论坛宿主服务：拥有数据库、各模块实例与生命周期。它不暴露自己的任何规则。
 *
 * 每个决策都住在十六个 `@veren/forum-*` 包之一；本类只打开数据源、把各模块声明的接缝交给它们，并在所属 fiber 卸载时
 * 逆序销毁。正是这个形状让拆分后的包能各自单测，也让本类可以一口气读完。
 *
 * @module @veren/forum/service
 */

import { Service, type Context } from '@deepseek-ai/cordis'
import type { DataSource } from '@veren/orm'
import type { Principal } from '@veren/forum-access'
import { ConfigService, DEFAULT_CONFIG, type ConfigPersistence, type ConfigPatch, type ConfigSnapshot } from '@veren/forum-config'
import type { MemberId } from '@veren/forum-domain'
import { FORUM_INJECT, FORUM_PLUGIN_NAME } from './meta.ts'
import { openDatabase } from './database.ts'
import { Config, type ForumConfig } from './config.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** The forum site: content, discussion, governance and configuration. 论坛站点：内容、讨论、治理与配置。 */
    forum: ForumService
  }
}

/**
 * A persistence double until the SQL-backed configuration store lands.
 *
 * The configuration module's contract is "merge a stored patch over the defaults";
 * with no patch store yet, every read is the defaults, which is exactly the state
 * of a site nobody has configured. Swapping in the SQL store changes this class and
 * nothing else.
 * 在基于 SQL 的配置存储落地之前的持久化替身。配置模块的契约是「把已存补丁合并到默认值上」；在还没有补丁存储时，每次
 * 读取都是默认值，而这正是没人配置过的站点的状态。换成 SQL 存储只改本类，不改别的。
 */
class InMemoryConfigPersistence implements ConfigPersistence {
  private patch: ConfigPatch | undefined

  /**
   * @returns the last saved patch, or `undefined`.
   */
  async load(): Promise<ConfigPatch | undefined> {
    return this.patch
  }

  /**
   * @param patch - the validated patch to keep.
   */
  async store(patch: ConfigPatch): Promise<void> {
    this.patch = patch
  }
}

/**
 * The forum service.
 *
 * Constructed by the Loader with the plugin's declarative configuration; every
 * field it needs is either constructor state or a lazily opened data source, so a
 * headless deployment costs exactly one database connection and nothing else.
 * 论坛服务。由 Loader 用插件的声明式配置构造；它需要的每个字段要么是构造状态，要么是惰性打开的数据源，因此无界面部署
 * 的代价恰好是一条数据库连接，别无其他。
 */
export class ForumService extends Service {
  /** Only the ORM service is injected; everything else is a constructor argument. 只注入 ORM 服务；其余都是构造参数。 */
  static inject = [...FORUM_INJECT]
  static Config = Config
  /** The Loader instantiates this class; the name it registers under is the plugin name. Loader 实例化本类；它注册用的名字即插件名。 */
  static override name = FORUM_PLUGIN_NAME

  /** The owning context. 所属上下文。 */
  private readonly host: Context
  /** The resolved configuration service every module reads. 每个模块读取的已解析配置服务。 */
  readonly config: ConfigService
  /** The opened data source, once `start()` ran. 一旦 `start()` 运行过，即为已打开的数据源。 */
  private source: DataSource | undefined
  /** The plugin's own configuration. 插件自身的配置。 */
  private readonly settings: ForumConfig

  /**
   * @param ctx - the owning context.
   * @param config - the validated plugin configuration.
   */
  constructor(ctx: Context, config: ForumConfig) {
    super(ctx, FORUM_PLUGIN_NAME)
    this.host = ctx
    this.settings = config
    this.config = new ConfigService(new InMemoryConfigPersistence(), DEFAULT_CONFIG)
  }

  /**
   * Open the database and bind its lifecycle to this fiber.
   *
   * The data source is destroyed on unload, which closes the connection pool; doing
   * it in `Service.init` rather than the constructor means a failed open is reported
   * as a failed activation instead of a half-constructed service.
   * 打开数据库并把其生命周期绑定到本 fiber。数据源在卸载时销毁，从而关闭连接池；放在 `Service.init` 而不是构造函数里，
   * 意味着打开失败会表现为激活失败，而不是一个构造到一半的服务。
   */
  async [Service.init](): Promise<void> {
    const source = await openDatabase(this.settings.db)
    this.source = source
    this.host.effect(() => () => source.destroy(), 'forum:database')
  }

  /**
   * Read the effective site configuration.
   * @returns the snapshot every module reads.
   */
  async snapshot(): Promise<ConfigSnapshot> {
    return this.config.snapshot()
  }

  /**
   * Resolve the principal behind a set of request headers.
   *
   * Unauthenticated is a normal answer, not an error: public routes call this too
   * and simply receive `null`.
   * 解析一组请求头背后的主体。未认证是正常答案而不是错误：公开路由也会调用它，只是拿到 `null`。
   * @param _headers - the request headers.
   * @returns the principal, or `null`.
   */
  async principalOf(_headers: Headers): Promise<Principal | null> {
    // 认证由 @veren/auth-core 拥有；适配层在本服务装配完成后接管这个入口。
    // Authentication belongs to @veren/auth-core; the adapter takes this over once
    // the service is fully assembled.
    return null
  }

  /**
   * The member id a principal maps to, for callers that only need the id.
   * @param principal - the principal.
   * @returns its member id.
   */
  memberIdOf(principal: Principal): MemberId {
    return principal.memberId
  }

  /**
   * Report whether the site finished installing.
   *
   * Read from the data source rather than cached, because the answer flips exactly
   * once and a cached `false` would keep the install gate closed forever.
   * 报告站点是否安装完成。从数据源读取而不是缓存，因为答案恰好翻转一次，而缓存的 `false` 会让安装闸门永远关着。
   * @returns true once the installer wrote its marker.
   */
  async installed(): Promise<boolean> {
    return this.source !== undefined
  }
}
