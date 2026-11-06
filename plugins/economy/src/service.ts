/**
 * The economy service: the one place the host's ORM, configuration and modules
 * meet.
 *
 * It prefers the host's `ctx.verenOrm` data source, so an embedded deployment
 * shares one connection and its tables are registered there. A profile install
 * cannot register entities through YAML, so the service then opens its own SQLite
 * file (see `database.ts`) and owns its lifetime. Activation synchronises when
 * configured, creates the one system account and repairs any quest a previous
 * crash left funded.
 *
 * 经济服务：宿主的 ORM、配置与模块相遇的唯一位置。
 *
 * 它优先使用宿主的 `ctx.verenOrm` 数据源，因此嵌入部署共用一条连接、其表注册在那边。profile 安装无法通过 YAML
 * 注册实体，服务于是自己打开一个 SQLite 文件（见 `database.ts`）并拥有其生命周期。激活时按配置同步、创建唯一的
 * 系统账户，并修复上次崩溃遗留的已资助任务。
 *
 * @module @veren/economy/service
 */

import { Service, type Context } from '@deepseek-ai/cordis'
import type {} from '@veren/orm/cordis'
import type { DataSource } from '@veren/orm'
import { asAccountId } from '@veren/economy-domain'
import { Config, normalizeConfig, type EconomyConfig } from './config.ts'
import { missingEntities, openEconomyDatabase } from './database.ts'
import { ActorDirectory } from './http-actors.ts'
import { mountEconomyHttp } from './http.ts'
import { mountSessionUsageBridge } from './session-bridge.ts'
import { EconomyRuntime, repositoriesOf } from './runtime.ts'
import { ensureAccountIn } from './ledger.ts'
import { parametersOf } from './policy.ts'
import { recoverQuests } from './quests.ts'
import { craftApi, type CraftApi } from './api-craft.ts'
import { connectorApi, evolutionApi, type ConnectorApi, type EvolutionApi } from './api-evolution.ts'
import { ledgerApi, type LedgerApi } from './api-ledger.ts'
import { mountApi, marketApi, rightsApi, type MarketApi, type MountApi, type RightsApi } from './api-market.ts'
import { patronApi, policyApi, socialApi, type PatronApi, type PolicyApi, type SocialApi } from './api-governance.ts'
import { questsApi, type QuestsApi } from './api-quests.ts'
import { operatorApi, type OperatorApi } from './api-operator.ts'

/** The service name, also the `ctx.economy` property and the inject key. 服务名，也是属性名与注入键。 */
export const ECONOMY_NAME = 'economy'

/** The fixed owner name of the system recycle account. 系统回收账户的固定所有者名。 */
export const RECYCLE_OWNER = 'system:recycle'

/**
 * The economy service.
 *
 * Constructed by the Loader with the plugin's declarative configuration; every
 * capability it exposes is an API object built on one runtime, so a page or a
 * tool composes a stable entry and never touches repositories.
 * 经济服务。由 Loader 用插件声明式配置构造；它暴露的每个能力都是建在一个运行时上的 API 对象，
 * 因此页面或工具组合稳定入口，永不触碰仓储。
 */
export class EconomyService extends Service {
  /** The host ORM service is the single hard dependency. 宿主 ORM 服务是唯一硬依赖。 */
  static inject = ['verenOrm'] as const
  /** The plugin configuration schema. 插件配置 schema。 */
  static Config = Config

  /** The runtime, created at activation once the ORM is bound. 激活时在 ORM 绑定后创建的运行时。 */
  private runtimeValue: EconomyRuntime | undefined
  /** The resolved configuration. 已解析配置。 */
  private readonly settings: EconomyConfig
  /** The caller seam the HTTP surface reads; a host may replace its resolver. HTTP 面读取的调用方接缝。 */
  readonly actors = new ActorDirectory()

  /** The resolved configuration, for handlers that gate optional surfaces. 已解析配置；供按开关挂载可选面的处理器使用。 */
  get economyConfig(): EconomyConfig {
    return this.settings
  }

  /** Accounts, balances, issuance. 账户、余额、发行。 */
  readonly ledger!: LedgerApi
  /** Funded quests and settlement. 带资金的任务与结算。 */
  readonly quests!: QuestsApi
  /** Catalog, orders and price references. 目录、订单与价格参考。 */
  readonly market!: MarketApi
  /** Licenses. 授权。 */
  readonly rights!: RightsApi
  /** Session assembly. 会话装配。 */
  readonly mounts!: MountApi
  /** Production orders. 生产单。 */
  readonly crafts!: CraftApi
  /** User budgets, usage and approvals. 用户预算、用量与批准。 */
  readonly patron!: PatronApi
  /** Published parameters, token budget and health. 已发布参数、token 预算与健康。 */
  readonly policy!: PolicyApi
  /** Negotiation and revision. 协商与版本。 */
  readonly social!: SocialApi
  /** Environments, candidates, trials and baselines. 环境、候选、试验与基线。 */
  readonly evolution!: EvolutionApi
  /** Controlled external access. 受控外界访问。 */
  readonly connector!: ConnectorApi
  /** Read-only founder view over the whole economy. 只读的全生态创始人视图。 */
  readonly operator!: OperatorApi

  /**
   * @param ctx - the owning context.
   * @param config - the plugin configuration, filled with defaults.
   */
  constructor(ctx: Context, config: Partial<EconomyConfig> = {}) {
    super(ctx, ECONOMY_NAME)
    this.settings = normalizeConfig(config)
  }

  /** The runtime; reading it before activation is a programming fault, not a user error. 运行时；激活前读取是编程故障。 */
  get runtime(): EconomyRuntime {
    if (this.runtimeValue === undefined) throw new Error('economy: the service is not initialised')
    return this.runtimeValue
  }

  /** Validate the host contract, synchronise, create system accounts, repair quests. 校验契约、同步、建系统账户、修复任务。 */
  protected async [Service.init](): Promise<void> {
    const source = await this.connection()
    const runtime = new EconomyRuntime(source, this.settings)
    if (this.settings.autoSync) await runtime.source.synchronize()
    await this.openSystemAccounts(runtime)
    await parametersOf(runtime)
    this.runtimeValue = runtime
    this.bindApis(runtime)
    await recoverQuests(runtime)
    this.mountHttpSurface()
    mountSessionUsageBridge(this.ctx, () => this.runtime)
  }

  /**
   * Pick the connection that carries the economy tables.
   *
   * The shared source wins whenever it already carries every economy entity. Otherwise the service
   * opens its own file; when that is disabled too, the configured `requireEntities` decides whether
   * the misconfiguration fails loud or is reported and left to fail at the first query.
   * @returns the data source the runtime uses.
   */
  private async connection(): Promise<DataSource> {
    const shared = this.ctx.verenOrm.dataSource
    const missing = missingEntities(shared)
    if (missing.length === 0) return shared
    const own = await openEconomyDatabase(this.settings).catch((error: unknown) => {
      if (this.settings.requireEntities) throw error
      process.stderr.write(`economy: ${error instanceof Error ? error.message : String(error)}\n`)
      return shared
    })
    if (own !== shared) this.ctx.effect(() => async () => { await own.destroy() }, 'economy:owned-database')
    return own
  }

  /**
   * Mount the HTTP surface when the host has a web server.
   *
   * The probe runs through `ctx.inject`, not once in `init`: a headless host has
   * no web server row, and an injection callback mounts the surface only when it
   * appears, without this service depending on it.
   */
  private mountHttpSurface(): void {
    this.ctx.inject(['webServer'], injected => {
      injected.effect(() => mountEconomyHttp(injected, this, this.actors), 'economy:http')
    })
  }

  /**
   * Ensure the one system account money is recycled into.
   * @param runtime - the runtime.
   */
  private async openSystemAccounts(runtime: EconomyRuntime): Promise<void> {
    const recycle = await runtime.transaction(async manager => ensureAccountIn(repositoriesOf(manager), runtime, {
      ownerKind: 'system', ownerId: RECYCLE_OWNER, controllerId: 'system',
    }))
    runtime.setRecycleAccount(asAccountId(recycle.id))
  }

  /**
   * Build every API object over the activated runtime.
   * @param runtime - the runtime.
   */
  private bindApis(runtime: EconomyRuntime): void {
    Object.assign(this, {
      ledger: ledgerApi(runtime),
      quests: questsApi(runtime),
      market: marketApi(runtime),
      rights: rightsApi(runtime),
      mounts: mountApi(runtime),
      crafts: craftApi(runtime),
      patron: patronApi(runtime),
      policy: policyApi(runtime),
      social: socialApi(runtime),
      evolution: evolutionApi(runtime),
      connector: connectorApi(runtime),
      operator: operatorApi(runtime),
    })
  }
}
