/**
 * The forum service: the one place configuration, the database and the surfaces meet.
 *
 * One `Service` per site. It owns the data source and the configuration service, and it
 * adds the two optional faces — the HTTP mount and the installer — when the host supports
 * them. The read side lives in `service-reads-live.ts` and the installer wiring in
 * `service-install.ts`, because "how a page reads" and "what happens on first start" are
 * distinct jobs from "keep the database open".
 *
 * 论坛服务：配置、数据库与各个面相遇的唯一位置。
 *
 * 每个站点一个 `Service`。它拥有数据源与配置服务，并在宿主支持时加上两个可选面——HTTP 挂载与安装器。读侧住在
 * `service-reads-live.ts`，安装器接线住在 `service-install.ts`，因为「页面怎么读」与「首次启动发生什么」是不同于
 * 「保持数据库打开」的两件事。
 *
 * @module @veren/forum/service
 */

import { Service, type Context } from '@deepseek-ai/cordis'
import type { DataSource, EntityManager } from '@veren/orm'
import type { Principal } from '@veren/forum-access'
import type { InstallInput } from '@veren/forum-bootstrap'
import { ConfigService, DEFAULT_CONFIG, type ConfigPersistence, type ConfigPatch, type ConfigSnapshot } from '@veren/forum-config'
import { resolvePrincipal } from '@veren/forum-account'
import { FORUM_INJECT, FORUM_PLUGIN_NAME } from './meta.ts'
import {
  AGENT_PERSON_SERVICE_KEY, personBindingOf, personDirectoryOf, type PersonReader,
} from './person-seam.ts'
import { openDatabase } from './database.ts'
import { buildRoutes, PUBLIC_ROUTES } from './routes.ts'
import { mountHttp } from './http-mount.ts'
import { Config, type ForumConfig } from './config.ts'
import { createAuthGateway, createRoleSeam } from './auth-gateway.ts'
import { createProfileStore } from './profile-store.ts'
import { buildPublishService } from './service-write.ts'
import { settleAcceptanceOver, writeCommentOver } from './service-discuss.ts'
import { runFacade, type FacadeInput, type FacadeOp } from './service-facade.ts'
import { downloadAttachmentOver, localDriver, setDownloadScoreOver, uploadAttachmentOver } from './service-attachment.ts'
import { providersOver } from './service-provider.ts'
import { markAllReadOver, markReadOver } from './service-inbox.ts'
import { ACCOUNT_KEYS, ACCOUNT_ROUTES, buildAuth, forwardAccount } from './account-routes.ts'
import { applyTopicAction } from './console-actions.ts'
import { applyArticleAction } from './article-audit.ts'
import { readCrudRows, writeCrudRow } from './console-crud.ts'
import { judgeReport } from './report-audit.ts'
import { rebuildSearchIndex } from './search-rebuild.ts'
import { isInstalled, mintAndWriteToken, runInstall } from './service-install.ts'
import {
  readArticle, readCatalog, readConsolePage, readInbox, readOverview, readPublicConfig, readSearch,
  readTopic, type ReadContext,
} from './service-reads-live.ts'
import type {
  ArticleSummaryView, CatalogQuery, SearchHit, TopicDetailView,
} from './views.ts'
import type {
  CatalogPageView, ConsolePageView, InboxPageView, OverviewView, PublicConfigView,
} from './service-reads.ts'

/**
 * Store-backed configuration: the patch the operator saved, if any.
 *
 * Loaded once at activation and kept in memory, so a read never waits on storage. A null
 * patch means "the site still runs on the defaults".
 * 基于存储的配置：运营者保存过的补丁（若有）。在激活时加载一次并留在内存，因此读取从不等待存储。空补丁意味着「站点仍跑在
 * 默认值上」。
 */
class StoredConfig implements ConfigPersistence {
  /** The saved patch, or `undefined` before the first save. 已保存的补丁，首次保存前为 `undefined`。 */
  private patch: ConfigPatch | undefined

  /**
   * Read the persisted patch.
   * @returns the patch, or `undefined`.
   */
  async load(): Promise<ConfigPatch | undefined> {
    return this.patch
  }

  /**
   * Keep the patch. A database write belongs to the config module, which is not wired yet.
   * 保留补丁。写库属于配置模块，该模块尚未接线。
   * @param patch - the validated patch to keep.
   */
  async store(patch: ConfigPatch): Promise<void> {
    this.patch = patch
  }
}

/**
 * The forum service.
 *
 * Constructed by the Loader with the plugin's declarative configuration; every field it
 * needs is either constructor state or a lazily opened data source, so a headless
 * deployment costs exactly one database connection and nothing else.
 * 论坛服务。由 Loader 用插件的声明式配置构造；它需要的每个字段要么是构造状态，要么是惰性打开的数据源，因此无界面部署的
 * 代价恰好是一条数据库连接，别无其他。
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
  /** The opened data source, once `init()` ran. 一旦 `init()` 运行过，即为已打开的数据源。 */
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
    this.config = new ConfigService(new StoredConfig(), DEFAULT_CONFIG)
  }

  /**
   * Open the database and bind its lifetime to this fiber.
   *
   * Opening here rather than in the constructor means a failed open is reported as a failed
   * activation instead of a half-constructed service. The token and the HTTP mount follow,
   * in that order: a site must be installable before it can be read.
   * 在这里而不是构造函数里打开数据库，意味着打开失败会表现为激活失败，而不是一个构造到一半的服务。令牌与 HTTP 挂载随后
   * 进行，顺序如此：站点必须先可安装，然后才可读取。
   */
  async [Service.init](): Promise<void> {
    const source = await openDatabase(this.settings.db)
    this.source = source
    this.host.effect(() => () => source.destroy(), 'forum:database')
    await mintAndWriteToken(source, this.settings, this.host.logger as never)
    this.mountSurface()
  }

  /**
   * A logger that tolerates a context without one, since a test context has none.
   * @returns the logger, or `undefined`.
   */
  /**
   * Mount the HTTP surface when this host has a web server.
   *
   * The probe runs through `ctx.inject`, not once in `init`: the host registers `webServer`
   * as its own plugin row, so a one-shot check would silently skip depending on which row
   * the Loader started first.
   * 宿主有 Web 服务器时挂 HTTP 面。探测走 `ctx.inject` 而不是在 `init` 里做一次：宿主把 `webServer` 作为自己的插件行
   * 注册，一次性检查会随 Loader 先启动哪一行而静默跳过。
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
   * The entity manager, or `undefined` before the database opens.
   * 实体管理器，数据库打开前为 `undefined`。
   * @returns the manager, or `undefined`.
   */
  private manager(): EntityManager | undefined {
    return this.source?.manager
  }

  /** Read the effective site configuration. 读取生效的站点配置。 */
  async snapshot(): Promise<ConfigSnapshot> {
    return this.config.snapshot()
  }

  /**
   * Resolve the principal behind a set of request headers.
   *
   * Unauthenticated is a normal answer, not an error: public routes call this too and
   * simply receive `null`. What a principal *means* — observation window, mute state,
   * effective grants — belongs to `@veren/forum-account`; this method assembles the facts.
   * 解析一组请求头背后的主体。未认证是正常答案而不是错误：公开路由也会调用它，只是拿到 `null`。主体**意味着什么**归
   * `@veren/forum-account`；本方法负责组装事实。
   * @param headers - the request headers.
   * @returns the principal, or `null`.
   */
  async principalOf(headers: Headers): Promise<Principal | null> {
    const manager = this.manager()
    if (manager === undefined) return null
    const persons = this.host.get(AGENT_PERSON_SERVICE_KEY) as PersonReader | undefined
    const deps = {
      auth: createAuthGateway({ source: () => manager, now: () => Date.now() }),
      profiles: createProfileStore(() => manager, () => Date.now()),
      roles: createRoleSeam(() => manager),
      persons: { personOf: async (incoming: Headers) => await personBindingOf(persons, incoming) },
      now: () => Date.now(),
    }
    return await resolvePrincipal(deps, this.config, headers)
  }

  /** Whether the site finished installing, decided by the install marker. 站点是否安装完毕，由安装标记决定。 */
  async installed(): Promise<boolean> {
    return this.source === undefined ? false : isInstalled(this.source.manager)
  }

  /**
   * Run one installation.
   * @param input - the operator's submission.
   * @returns the owner's member id.
   */
  async install(input: InstallInput): Promise<string> {
    if (this.source === undefined) throw new Error('forum: the database is not open')
    return await runInstall(this.source, this.settings, input)
  }

  /** Publish one topic, tweet or question. 发布一条话题、动态或问答。 */
  async publish(input: Parameters<ReturnType<typeof buildPublishService>['publish']>[0]): Promise<{ readonly topicId: string, readonly status: string }> {
    return await buildPublishService(this.source, this.config).publish(input)
  }

  /** Write one comment. 写一条评论。 */
  async writeComment(input: Parameters<typeof writeCommentOver>[2]): Promise<string> {
    return await writeCommentOver(this.source, this.config, input)
  }

  /** Record or revoke a question's acceptance. 记录或撤销问答采纳。 */
  async acceptAnswer(principal: Principal, topicId: string, body: Readonly<Record<string, unknown>>): Promise<unknown> {
    return await settleAcceptanceOver(this.source, this.config, principal, topicId, body)
  }

  // 所有规则住在领域包里的操作都经这里转发，服务本身只保留数据库、配置与各面的职责。
  // Every operation whose rules live in a domain package forwards through here; the service
  // keeps only the database, the configuration and the surfaces.
  /**
   * Forward one operation to the package that owns its rules.
   * @param op - which operation.
   * @param input - what it carries.
   * @returns the operation's result.
   */
  async run(op: FacadeOp, input: FacadeInput = {}): Promise<unknown> {
    return await runFacade({ source: () => this.source, config: () => this.config, manager: () => this.manager() }, op, input)
  }

  /** Upload, download or re-price one attachment. 上传、下载或重设一个附件的积分。 */
  async attachments(action: 'upload' | 'download' | 'score', principal: Principal | null, body: unknown, id?: string): Promise<unknown> {
    if (action === 'upload') return await uploadAttachmentOver(this.source, this.config, localDriver(), principal, body)
    if (action === 'download') return await downloadAttachmentOver(this.source, principal, id ?? '')
    return await setDownloadScoreOver(this.source, principal, body)
  }

  /** Read a provider config, bind an external identity, or list one member bindings. 提供方配置、绑定与已绑定清单。 */
  async providers(action: string, input: unknown): Promise<unknown> {
    return await providersOver({ source: () => this.source, config: () => this.config }, action, input)
  }

  /** Mark one message or the whole inbox read. 把一条消息或整个收件箱标为已读。 */
  async inboxWrite(action: 'all' | 'one', memberId: string, id?: string): Promise<unknown> {
    return action === 'all'
      ? await markAllReadOver(this.source, memberId)
      : await markReadOver(this.source, memberId, id ?? '')
  }

  /** The read context, bound to this service's own manager and configuration. 读上下文。 */
  private readContext(): ReadContext {
    return {
      manager: () => this.manager(),
      snapshot: () => this.config.snapshot(),
      authors: () => personDirectoryOf(this.host.get(AGENT_PERSON_SERVICE_KEY) as PersonReader | undefined),
    }
  }

  /** Forward one account operation to auth-core. 把一次账号操作转发给 auth-core。 */
  async account(key: string, input: { readonly headers: Headers, readonly body: unknown, readonly query: Readonly<Record<string, string>> }): Promise<unknown> {
    const auth = await buildAuth(this.source, this.config)
    if (auth === undefined) throw new Error('forum: the database is not open')
    const route = ACCOUNT_ROUTES.find(entry => ACCOUNT_KEYS[entry.path] === key)
    if (route === undefined) throw new Error(`forum: no account route ${key}`)
    return await forwardAccount(auth, route, input)
  }

  async publicConfig(): Promise<PublicConfigView> {
    return await readPublicConfig(this.readContext())
  }

  /** @param query - the board, keyword, tag and sort. @returns the page. 目录页。 */
  async catalog(query: CatalogQuery): Promise<CatalogPageView> {
    return await readCatalog(this.readContext(), query)
  }

  /** @param id - the topic id. @returns the topic, or `undefined`. 话题，或 `undefined`。 */
  async topic(id: string): Promise<TopicDetailView | undefined> {
    return await readTopic(this.readContext(), id)
  }

  /**
   * Read one article.
   * @param id - the article id.
   * @returns the article, or `undefined`.
   */
  async article(id: string): Promise<ArticleSummaryView | undefined> {
    return await readArticle(this.readContext(), id)
  }

  /**
   * Run one search.
   * @param keyword - the keyword.
   * @returns the hits.
   */
  async search(keyword: string): Promise<readonly SearchHit[]> {
    return await readSearch(this.readContext(), keyword)
  }

  /**
   * Read one member's inbox.
   * @param memberId - the member.
   * @returns the inbox page.
   */
  async inbox(memberId: string): Promise<InboxPageView> {
    return await readInbox(this.readContext(), memberId)
  }

  /**
   * Read the console overview.
   * @returns the overview.
   */
  async overview(): Promise<OverviewView> {
    return await readOverview(this.readContext())
  }

  /** @param resource - the resource name. @param page - the one-based page number. @returns the page. 运营台列表页。 */
  async list(resource: string, page: number): Promise<ConsolePageView> {
    return await readConsolePage(this.readContext(), resource, page)
  }

  /**
   * Apply one console action to one topic.
   * 对一条话题施加一个运营台动作。
   * @param segment - the action's URL segment.
   * @param topicId - the topic to act on.
   * @param body - the request body, whose `enabled` carries the desired flag state.
   * @returns what changed.
   */
  /**
   * Adjudicate one report.
   * 裁决一条举报。
   * @param body - the request body, carrying the report id and the verdict.
   * @returns what was recorded.
   */
  async auditReport(body: unknown, judgeId: string): Promise<unknown> {
    const record = typeof body === 'object' && body !== null ? body as Record<string, unknown> : {}
    // 裁决人取调用方主体，不取请求体里的自述：它要回答「这是谁定的」，而自述不是证据。
    // The judge is the caller's principal rather than a claim in the body: it answers "who decided
    // this", and a claim is not evidence.
    return await judgeReport(this.source, String(record.id ?? ''), record.verdict, judgeId)
  }

  /**
   * Rebuild the whole search index from the published tables.
   * 从已发布的表重建整个搜索索引。
   * @returns how many documents the index now holds.
   */
  /**
   * Apply one console action to one article.
   * 对一篇文章施加一个运营台动作。
   * @param action - the action to take.
   * @param articleId - the article to act on.
   * @returns what changed.
   */
  /**
   * Read or write one simple console resource.
   * 读取或写入一个简单的运营台资源。
   * @param segment - the resource segment.
   * @param action - `list`, `create`, `update` or `delete`.
   * @param id - the row id, ignored by `list` and `create`.
   * @param input - the page number for `list`, the columns to write otherwise.
   * @returns the rows or what changed.
   */
  async crud(segment: string, action: string, id: string, input: unknown): Promise<unknown> {
    if (action === 'list') return await readCrudRows(this.source, segment, Number(input) * 20, 20)
    const patch = typeof input === 'object' && input !== null ? input as Record<string, unknown> : {}
    return await writeCrudRow(this.source, segment, action, id, patch)
  }

  async articleAction(action: string, articleId: string): Promise<unknown> {
    return await applyArticleAction(this.source, action, articleId)
  }

  async reindex(): Promise<{ readonly indexed: number }> {
    return await rebuildSearchIndex(this.source)
  }

  async topicAction(segment: string, topicId: string, body: unknown): Promise<unknown> {
    const record = typeof body === 'object' && body !== null ? body as Record<string, unknown> : {}
    return await applyTopicAction(this.source, segment, topicId, record.enabled !== false)
  }
}
