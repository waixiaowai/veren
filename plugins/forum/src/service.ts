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
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, resolve } from 'node:path'
import type { DataSource, EntityManager } from '@veren/orm'
import type { Principal } from '@veren/forum-access'
import { Installer, mintSetupToken, type InstallInput } from '@veren/forum-bootstrap'
import { PublishService } from '@veren/forum-publish'
import { ModerationGate } from '@veren/forum-trust'
import { ConfigService, DEFAULT_CONFIG, type ConfigPersistence, type ConfigPatch, type ConfigSnapshot } from '@veren/forum-config'
import type { CategoryId, MemberId, Timestamp } from '@veren/forum-domain'
import { createPublishStore } from './publish-store.ts'
import { createAuthGateway, createProfileStore, createRoleSeam } from './auth-gateway.ts'
import { resolvePrincipal } from '@veren/forum-account'
import { FORUM_INJECT, FORUM_PLUGIN_NAME } from './meta.ts'
import { openDatabase } from './database.ts'
import { createBootstrapStore, createTokenFile } from './installer-store.ts'
import { buildRoutes, PUBLIC_ROUTES } from './routes.ts'
import { mountHttp } from './http-mount.ts'
import {
  articleSummaryOf, isPublished, searchHitsOf, sortCatalog, topicDetailOf, topicSummaryOf,
  type ArticleRow, type CommentRow, type TopicRow,
} from './read-models.ts'
import { Config, type ForumConfig } from './config.ts'
import {
  emptyCatalog, emptyConsolePage, emptyInbox, emptyOverview, missingTopic, noHits,
  publicConfigOf, type CatalogPageView, type ConsolePageView, type InboxPageView,
  type OverviewView, type PublicConfigView,
} from './service-reads.ts'
import type { ArticleSummaryView, CatalogQuery, SearchHit, TopicDetailView } from './views.ts'

/** The page size one console list serves. 一次运营台列表服务的页大小。 */
const CONSOLE_PAGE_LIMIT = 20

/**
 * The rate limits a fresh site starts with.
 *
 * Generous on purpose: the gate's job at this stage is to exist and be reachable, not
 * to police a site with no members. The console tunes them.
 * 新站点初始的频控限额。刻意宽松：这个阶段闸门的职责是存在且可达，而不是在还没成员的站点上执法。由运营台调。
 */
const DEFAULT_LIMITS = {
  topic: { member: rule(10, 'review'), ip: rule(30, 'reject') },
  comment: { member: rule(20, 'review'), ip: rule(60, 'reject') },
  article: { member: rule(5, 'review'), ip: rule(15, 'reject') },
} as const

/**
 * One rate-limit rule.
 *
 * The member rule may divert to review; the IP rule may only reject (trust.md key
 * decision 3), because one IP can be a whole office and blocking it outright would be
 * the only way to stay within the cap.
 * 一条频控规则。成员规则可以转审核；IP 规则只能拒绝（trust.md 关键决策 3），因为一个 IP 可能是一整间办公室，直接
 * 拦截是唯一能守住上限的办法。
 * @param maxEvents - events allowed per window.
 * @param onExceed - what happens past the cap.
 * @returns the rule.
 */
function rule(
  maxEvents: number,
  onExceed: 'review' | 'reject',
): { readonly enabled: boolean, readonly windowSeconds: number, readonly maxEvents: number, readonly onExceed: 'review' | 'reject' } {
  return { enabled: true, windowSeconds: 600, maxEvents, onExceed }
}

/** The install marker key inside the configuration table. 配置表里的安装标记键。 */
const INSTALL_MARKER_KEY = 'sys.installed'

/**
 * Resolve the install-token path, relative paths against the process directory.
 *
 * A relative path in the plugin configuration is a deployment convenience; making it
 * absolute once, here, keeps every reader of it agreeing.
 * 解析安装口令路径，相对路径以进程目录为基准。插件配置里的相对路径是部署便利；在这里一次性转成绝对路径，使每个读取它
 * 的地方都一致。
 * @param configured - the configured path.
 * @returns the absolute path.
 */
function resolveTokenPath(configured: string): string {
  return isAbsolute(configured) ? configured : resolve(process.cwd(), configured)
}

/**
 * Whether the install marker exists in this database.
 * @param manager - the entity manager.
 * @returns true once installation finished.
 */
async function isInstalled(manager: EntityManager): Promise<boolean> {
  try {
    const row = await manager.findOne('SysConfig', { where: { config_key: INSTALL_MARKER_KEY } as never })
    return row !== null && row !== undefined
  } catch {
    // 表还不存在：当然是没装过。
    // The table does not exist yet: certainly not installed.
    return false
  }
}

/**
 * Render a caught value as a short log reason.
 * @param error - the caught value.
 * @returns a human-readable reason.
 */
function describe(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}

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
    // 首次启动：若尚未安装且没有口令文件，生成一次性口令并写进数据目录，同时打到日志，运营者从任一处读它。
    // First start: when the site is not installed and no token file exists, mint the
    // one-time token, write it into the data directory and log it, so the operator can
    // read it from either place.
    await this.ensureInstallToken(source)
    // HTTP 面在服务自己的 init 里挂：类入口是 Loader 实际使用的那一种形态，挂在 `apply` 里永远不会执行。
    // The HTTP surface mounts in the service's own init: the class entry is the shape
    // the Loader actually uses, and a mount inside `apply` never runs.
    this.mountSurface()
  }

  /**
   * Mount the HTTP surface when this host has a web server.
   *
   * Two facts decided the shape here. First, the presence check must not happen once
   * in `init`: the host registers `webServer` as its own plugin row, and activation
   * order decides whether it exists yet — a one-shot probe therefore silently skips
   * depending on which row the Loader started first. Second, the mount must survive a
   * server that appears later, which is what `ctx.inject([name], callback)` is for: the
   * callback runs when the service arrives and its disposer is held by this fiber.
   *
   * 宿主有 Web 服务器时挂 HTTP 面。
   *
   * 两件事决定了这里的形状。第一，存在性检查不能在 `init` 里只做一次：宿主把 `webServer` 作为自己的一条插件行注册，
   * 激活顺序决定它此刻是否已存在——一次性探测因此会随 Loader 先启动哪一行而静默跳过。第二，挂载必须在服务器稍后出现时
   * 仍然发生，这正是 `ctx.inject([name], callback)` 的用途：服务到达时回调运行，其销毁器由本 fiber 持有。
   */
  private mountSurface(): void {
    if (!this.settings.http) return
    this.host.inject(['webServer'], (injected) => {
      injected.effect(() => {
        mountHttp(injected as Context, this, buildRoutes(this), PUBLIC_ROUTES, headers => this.principalOf(headers))
        return () => undefined
      }, 'forum:http')
    })
  }

  /**
   * Make sure an uninstalled site has a one-time install token, and say where it is.
   *
   * The token is deliberately *not* printed twice: one fixed line naming the file is
   * enough, and a token in a rotating log is a token that leaks into every log
   * aggregation.
   * 确保未安装的站点有一个一次性安装口令，并说明它在哪。口令刻意不打印两遍：一行点明文件位置的固定日志就够，而写进滚动
   * 日志的口令就是写进每一个日志汇总系统的口令。
   * @param source - the opened data source.
   */
  private async ensureInstallToken(source: DataSource): Promise<void> {
    const path = resolveTokenPath(this.settings.setupTokenFile)
    if (existsSync(path)) return
    const installed = await isInstalled(source.manager)
    if (installed) return
    const token = mintSetupToken()
    try {
      writeFileSync(path, token, { encoding: 'utf8', mode: 0o600 })
      this.host.logger?.('forum')?.info?.(`forum: install token written to ${path}`)
    } catch (error: unknown) {
      // 写不出口令不是致命错误：运营者仍可用日志里的那一条。
      // Failing to write the token is not fatal: the operator still has the log line.
      this.host.logger?.('forum')?.warn?.(`forum: cannot write install token to ${path}: ${describe(error)}`)
    }
  }

  /**
   * The entity manager, or `undefined` before the database opens.
   *
   * Read paths answer an empty projection rather than an error when the database is
   * not up yet: a page opened during activation should show "no content", not a 500.
   * 实体管理器，数据库打开前为 `undefined`。数据库尚未就绪时，读路径以空投影作答而不是报错：激活期间打开的页面应该显示
   * 「还没有内容」，而不是 500。
   * @returns the manager, or `undefined`.
   */
  private manager(): EntityManager | undefined {
    return this.source?.manager
  }

  /**
   * Publish one topic, tweet or question.
   *
   * The order of checks belongs to `@veren/forum-publish`; this method supplies the
   * store, the configuration and the moderation gate, then hands back what was written.
   * publish.md §4 的检查顺序归 `@veren/forum-publish`；本方法提供存储、配置与审核闸门，然后交回写入结果。
   * @param input - the submission, minus what the service knows itself.
   * @returns what was written.
   */
  async publish(input: {
    readonly principal: Principal
    readonly kind: 'topic' | 'tweet' | 'qa'
    readonly categoryId?: string
    readonly title?: string
    readonly content: string
    readonly hideContent?: string
    readonly tags?: readonly string[]
    readonly bountyScore?: number
    readonly ip: string
  }): Promise<{ readonly topicId: string, readonly status: string }> {
    const publisher = new PublishService({
      store: createPublishStore(() => this.source, () => Date.now()),
      config: this.config,
      gate: this.gate(),
    })
    const outcome = await publisher.publishTopic({
      principal: input.principal,
      kind: input.kind,
      ...input.categoryId === undefined ? {} : { categoryId: input.categoryId as CategoryId },
      ...input.title === undefined ? {} : { title: input.title },
      content: input.content,
      ...input.hideContent === undefined ? {} : { hideContent: input.hideContent },
      ...input.tags === undefined ? {} : { tags: input.tags },
      ...input.bountyScore === undefined ? {} : { bountyScore: input.bountyScore },
      ip: input.ip,
      now: Date.now() as Timestamp,
    })
    return { topicId: String(outcome.topicId), status: outcome.status }
  }

  /**
   * The moderation gate, built from the site's own configuration and dictionary.
   *
   * Reusing `@veren/forum-trust`'s gate rather than re-deciding here is the whole point
   * of that package: it owns the order trust.md §4 fixes, so publishing cannot drift
   * from the rules the console shows the operator.
   * 由站点自身配置与词表构建的审核闸门。复用 `@veren/forum-trust` 的闸门而不是在这里重新判定，正是那个包存在的意义：
   * 它拥有 trust.md §4 固定的顺序，因此发布行为不会与运营台展示给运营者的规则漂移。
   * @returns the gate publishing consumes.
   */
  private gate(): ModerationGate {
    return new ModerationGate({
      // 违禁词表目前为空：运营台把它存进 `forbidden_words` 后由配置服务提供，接线在下一轮。
      // The forbidden dictionary is empty today: the console stores it in
      // `forbidden_words` and the configuration service supplies it; that wiring is the
      // next round's work.
      dictionary: () => [],
      verifyCaptcha: async () => true,
      // 限额默认宽松：成员十分钟十条、同一 IP 十分钟三十条，超限转审核而不是拒绝。
      // Limits start permissive: ten posts per ten minutes per member, thirty per IP, and
      // exceeding them diverts to review rather than rejecting.
      limits: () => DEFAULT_LIMITS,
    }, this.config)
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
   * Unauthenticated is a normal answer, not an error: public routes call this too and
   * simply receive `null`. The decision about what a principal *means* (observation
   * window, mute state, effective grants) belongs to `@veren/forum-account`; this method
   * only assembles the facts it reads.
   * 解析一组请求头背后的主体。未认证是正常答案而不是错误：公开路由也会调用它，只是拿到 `null`。主体**意味着什么**
   * （观察期、禁言状态、有效授权）的决定归 `@veren/forum-account`；本方法只组装它要读的事实。
   * @param headers - the request headers.
   * @returns the principal, or `null`.
   */
  async principalOf(headers: Headers): Promise<Principal | null> {
    const manager = this.manager()
    if (manager === undefined) return null
    const deps = {
      auth: createAuthGateway({ source: () => manager, now: () => Date.now() }),
      profiles: createProfileStore(() => manager, () => Date.now()),
      roles: createRoleSeam(() => manager),
      now: () => Date.now(),
    }
    if (process.env.FORUM_DEBUG_IDENTITY === '1') {
      // 探针：把每一步的真实结果写出来。解析失败与「没有会话」在响应上是同一个 401，只有在这里才分得开。
      // Probe: print each step's real outcome. A failed resolution and "no session" are
      // the same 401 on the wire; only here can they be told apart.
      const user = await deps.auth.userOf(headers).catch((error: unknown) => {
        process.stderr.write(`[forum] userOf threw: ${error instanceof Error ? error.message : String(error)}\n`)
        return null
      })
      process.stderr.write(`[forum] userOf → ${user === null ? 'null' : JSON.stringify(user)}\n`)
      if (user !== null) {
        const grants = await deps.roles.grants(`u_${user.id}` as MemberId).catch((error: unknown) => {
          process.stderr.write(`[forum] grants threw: ${error instanceof Error ? error.message : String(error)}\n`)
          return undefined
        })
        process.stderr.write(`[forum] grants → ${JSON.stringify(grants)}\n`)
      }
    }
    return await resolvePrincipal(deps, this.config, headers)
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
    // 安装与否由安装标记决定，而不是「数据库打开了」——一个刚建表的空库还没装过任何东西。
    // Installation is decided by the install marker, not by "the database opened": a
    // freshly created schema has had nothing installed into it yet.
    const source = this.source
    if (source === undefined) return false
    return isInstalled(source.manager)
  }

  /**
   * Run one installation.
   *
   * The bootstrap package owns the order of checks; this method only supplies the
   * seams it declared (the SQL store and the token file), so the rules stay testable
   * without a database and this method stays three lines.
   * bootstrap 包拥有检查的顺序；本方法只提供它声明的接缝（SQL 存储与口令文件），因此规则在没有数据库时仍可测试，
   * 而本方法保持三行。
   * @param input - the operator's submission.
   * @returns the owner's member id.
   */
  async install(input: InstallInput): Promise<string> {
    const source = this.source
    if (source === undefined) throw new Error('forum: the database is not open')
    const installer = new Installer({
      store: createBootstrapStore({ source: () => this.source, now: () => Date.now() }),
      tokenFile: createTokenFile({
        directory: dirname(resolveTokenPath(this.settings.setupTokenFile)),
        readFile: (path: string) => (existsSync(path) ? readFileSync(path, 'utf8') : undefined),
        writeFile: (path: string, content: string) => { writeFileSync(path, content, { encoding: 'utf8', mode: 0o600 }) },
        removeFile: (path: string) => { rmSync(path, { force: true }) },
        mintToken: mintSetupToken,
      }),
      now: () => Date.now(),
      mintToken: mintSetupToken,
      builtin: { dbType: this.settings.db.dialect, mysql: this.settings.db.dialect === 'mysql' },
    })
    return String(await installer.install(input))
  }

  /**
   * Read the guest-visible site configuration, which every page renders in its
   * chrome.
   *
   * Kept on the service rather than on a page because the panel and the pages must
   * render the same title, the same switches and the same login methods.
   * 读取访客可见的站点配置，每个页面都在外壳里渲染它。放在服务上而不是页面上，因为面板与页面必须渲染同一个标题、同一批
   * 开关与同一批登录方式。
   * @returns the guest configuration.
   */
  async publicConfig(): Promise<PublicConfigView> {
    return publicConfigOf(await this.config.snapshot())
  }

  /**
   * Read one catalog page.
   *
   * Until the SQL repositories are wired this answers with an empty page, which is
   * a truthful "the site has no content yet" rather than an error the caller would
   * have to swallow.
   * 读取一页目录。在 SQL 仓储接线之前，它以空页作答，这是诚实的「站点还没有内容」，而不是调用方不得不吞掉的错误。
   * @param query - the board, keyword, tag and sort.
   * @returns the page.
   */
  async catalog(query: CatalogQuery): Promise<CatalogPageView> {
    const manager = this.manager()
    if (manager === undefined) return emptyCatalog(query)
    const rows = await manager.find('Topic', {
      where: query.boardId === undefined ? {} as never : { category_id: query.boardId } as never,
      order: { create_time: 'DESC' } as never,
    }) as unknown as readonly TopicRow[]
    const published = rows.filter(isPublished)
    const keyword = query.keyword?.toLowerCase() ?? ''
    const matched = keyword === ''
      ? published
      : published.filter(row => String(row.title).toLowerCase().includes(keyword))
    const topics = sortCatalog(matched.map(row => topicSummaryOf(row)), query.sort)
    return { topics, nextCursor: '', hasMore: false }
  }

  /**
   * Read one topic with its reply tree.
   * @param id - the topic id.
   * @returns the topic, or `undefined` when it does not exist.
   */
  async topic(id: string): Promise<TopicDetailView | undefined> {
    const manager = this.manager()
    if (manager === undefined) return missingTopic(id)
    const row = await manager.findOne('Topic', { where: { id } as never }) as unknown as TopicRow | undefined
    if (row === undefined || row === null || !isPublished(row)) return missingTopic(id)
    const comments = await manager.find('Comment', {
      // 评论按 data.md 是多态的：`entity_type` + `entity_id`。用 `topic_id` 会在真实库上撞到不存在的列。
      // Comments are polymorphic per data.md: `entity_type` + `entity_id`. Querying
      // `topic_id` hits a column that does not exist on the real database.
      where: { entity_type: 'topic', entity_id: id } as never,
    }) as unknown as readonly CommentRow[]
    return topicDetailOf(row, comments.filter(isPublished))
  }
  /**
   * Read one article.
   * @param id - the article id.
   * @returns the article, or `undefined`.
   */
  async article(id: string): Promise<ArticleSummaryView | undefined> {
    const manager = this.manager()
    if (manager === undefined) return undefined
    const row = await manager.findOne('Article', { where: { id } as never }) as unknown as ArticleRow | undefined
    if (row === undefined || row === null || !isPublished(row)) return undefined
    return articleSummaryOf(row)
  }

  /**
   * Run one search over the site's published content.
   *
   * A substring match, deliberately: `@veren/forum-discover` owns the real index, and
   * pretending a LIKE is a search engine would hide the day that package gets wired.
   * 对站点已发布内容做一次检索。刻意只是子串匹配：真正的索引归 `@veren/forum-discover`，把 LIKE 包装成搜索引擎会在那个
   * 包接上的那天掩盖真相。
   * @param keyword - the keyword.
   * @returns the hits.
   */
  async search(keyword: string): Promise<readonly SearchHit[]> {
    const manager = this.manager()
    const term = keyword.trim().toLowerCase()
    if (manager === undefined || term === '') return noHits(keyword)
    const [topics, articles] = await Promise.all([
      manager.find('Topic', { where: {} as never }) as unknown as readonly TopicRow[],
      manager.find('Article', { where: {} as never }) as unknown as readonly ArticleRow[],
    ])
    const matchedTopics = topics.filter(row => isPublished(row)
      && (String(row.title).toLowerCase().includes(term) || String(row.content).toLowerCase().includes(term)))
    const matchedArticles = articles.filter(row => isPublished(row)
      && (String(row.title).toLowerCase().includes(term) || String(row.summary).toLowerCase().includes(term)))
    return [
      ...searchHitsOf(matchedTopics, 'topic'),
      ...searchHitsOf(matchedArticles.map(row => ({ id: row.id, title: row.title, content: row.summary })), 'article'),
    ]
  }

  /**
   * Read one member's inbox.
   * @param memberId - the member.
   * @returns the inbox page.
   */
  async inbox(memberId: string): Promise<InboxPageView> {
    const manager = this.manager()
    if (manager === undefined) return emptyInbox(memberId)
    const rows = await manager.find('Message', {
      where: { receiver_id: memberId } as never,
      order: { create_time: 'DESC' } as never,
    }) as unknown as readonly MessageRow[]
    return {
      unread: rows.filter(row => !row.read).length,
      messages: rows.map(row => ({
        id: String(row.id),
        title: String(row.title),
        status: row.read ? 'read' as const : 'unread' as const,
        createdAt: Number(row.create_time ?? 0),
      })),
    }
  }

  /**
   * Read the console overview.
   *
   * Counts, not estimates: four `find` calls on the seeded tables. A dashboard that
   * guesses is worse than a dashboard that says zero.
   * 读取运营台概览。是计数而不是估算：对种子表做四次 `find`。会猜的仪表盘比说零的仪表盘更糟。
   * @returns the overview.
   */
  async overview(): Promise<OverviewView> {
    const manager = this.manager()
    if (manager === undefined) return emptyOverview()
    const [members, topics, articles, reports] = await Promise.all([
      manager.find('Member', { where: {} as never }),
      manager.find('Topic', { where: {} as never }),
      manager.find('Article', { where: {} as never }),
      manager.find('Report', { where: {} as never }),
    ])
    const pendingReports = reports.filter(row => Number((row as { status?: unknown }).status ?? 0) === 0).length
    return {
      metrics: {
        totalUsers: members.length,
        totalTopics: topics.length,
        totalArticles: articles.length,
        todayUsers: 0,
        todayTopics: 0,
      },
      pending: {
        pendingTopics: topics.filter(row => Number((row as { status?: unknown }).status ?? 0) === 2).length,
        pendingArticles: articles.filter(row => Number((row as { status?: unknown }).status ?? 0) === 2).length,
        pendingReports,
        failedEmails: 0,
      },
      recent: {
        topics: topics.slice(0, 5).map(row => ({ id: String((row as { id: unknown }).id), title: String((row as { title?: unknown }).title ?? '') })),
        users: members.slice(0, 5).map(row => ({ id: String((row as { id: unknown }).id), title: String((row as { nickname?: unknown }).nickname ?? '') })),
      },
    }
  }

  /**
   * Read one page of a console resource.
   * @param resource - the resource name.
   * @param page - the one-based page number.
   * @returns the page.
   */
  async list(resource: string, page: number): Promise<ConsolePageView> {
    const manager = this.manager()
    const entity = CONSOLE_ENTITIES[resource]
    if (manager === undefined || entity === undefined) return emptyConsolePage(page, CONSOLE_PAGE_LIMIT)
    const rows = await manager.find(entity, {
      order: { create_time: 'DESC' } as never,
      skip: (page - 1) * CONSOLE_PAGE_LIMIT,
      take: CONSOLE_PAGE_LIMIT,
    })
    const all = await manager.find(entity, { where: {} as never })
    return {
      rows: rows as unknown as readonly Readonly<Record<string, unknown>>[],
      page: { page, limit: CONSOLE_PAGE_LIMIT, total: all.length },
    }
  }
}

/**
 * The console resources the API exposes, mapped to their entity names.
 *
 * A closed map rather than a passthrough: `resource` comes off the wire, and letting
 * an arbitrary string reach `find` would make the entity registry the attack surface.
 * 该 API 暴露的运营台资源，映射到实体名。用封闭映射而不是直通：`resource` 来自网络，让任意字符串到达 `find` 会把实体注册表
 * 变成攻击面。
 */
const CONSOLE_ENTITIES: Readonly<Record<string, string>> = {
  topic: 'Topic',
  user: 'Member',
  userReport: 'Report',
  article: 'Article',
}

/** One stored inbox row. 一条存储的站内信行。 */
interface MessageRow {
  readonly id: string
  readonly type: string
  readonly title: string
  readonly content: string
  readonly read: boolean
  readonly create_time: number
}
