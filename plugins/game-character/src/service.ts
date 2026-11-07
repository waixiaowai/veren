/**
 * The character service: one `ctx.gameCharacter` over the host's shared data
 * source when it carries the character tables, or over its own SQLite file.
 *
 * It exposes the book and nothing else; the scene, UI and economy are separate
 * layers.
 *
 * 角色服务：当宿主共享数据源带角色表时建在它上面，否则建在自己的 SQLite 文件上，暴露一个
 * `ctx.gameCharacter`。它只暴露角色簿；场景、界面与经济是独立层次。
 *
 * @module @veren/game-character/service
 */

import { isAbsolute, resolve } from 'node:path'
import { Service, type Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {} from '@veren/orm/cordis'
import { DataSource } from '@veren/orm'
import '@veren/orm/driver/sqlite'
import { CharacterBook } from './character.ts'
import { GameMarket } from './market.ts'
import { AssetBook } from './asset.ts'
import { RunMetricBook } from './metrics.ts'
import { backfillMetricOwners } from './metric-backfill.ts'
import { readBrowserSecret, verifyBrowserRequest, type HeaderMap } from '@veren/game-auth'
import { credentialKey } from '@deepseek-ai/dsh-credentials'
import { STARTER_CATALOG, type StarterCatalog } from './content.ts'
import { LocalInstallRegistry } from './install.ts'
import { mountCharacterHttp } from './http.ts'
import { StudioBook } from './studio.ts'
import { CHARACTER_ENTITIES, AssetRevisionSchema, AssetSchema, AssetUsageSchema, CharacterSchema, ContractSchema, EquipmentSchema, InventorySchema, ListingSchema, ProficiencySchema, ProjectSchema, QuestSchema, QuestStateSchema, RunMetricSchema, SkillSchema, StudioAssetSchema, StudioCapabilitySchema, StudioDecisionSchema, StudioMemberSchema, StudioSchema, WalletAccountSchema, WalletEntrySchema, WalletTransactionSchema, WorkSchema } from './entities.ts'

/** The service name, also the property it occupies on `ctx`. 服务名，也是它在 `ctx` 上占用的属性。 */
export const name = 'gameCharacter'

/** The character service configuration. 角色服务配置。 */
export interface Config {
  /** SQLite file used when the shared source carries no character tables. 共享源没有角色表时使用的自有文件。 */
  readonly databaseFile: string
  /** Whether to synchronise the character tables on activation. 激活时是否同步角色表。 */
  readonly autoSync: boolean
  /** Profile node_modules used to verify an equipment install reference. 用于校验装备安装引用的 profile node_modules。 */
  readonly profileDir: string
  /** Token required for mutating requests; empty means every write is refused. 写请求所需令牌；为空表示拒绝一切写入。 */
  readonly apiToken: string
  /** Explicit insecure dev mode: allow anonymous writes and say so in the log. 显式不安全开发模式：允许匿名写入并在日志中声明。 */
  readonly allowAnonymous: boolean
  /** Accept the DSH shell's authenticated browser cookie for writes. 接受 DSH 外壳已认证的浏览器 Cookie 写入。 */
  readonly browserSessionAuth: boolean
  /** Kernel SQLite file used to attribute legacy metric rows; empty skips the repair. 用于回填历史指标的内核库文件；为空则跳过。 */
  readonly kernelDatabaseFile: string
}

/** The schema the Loader validates. Loader 校验的 schema。 */
export const Config: z<Config> = z.object({
  databaseFile: z.string().default('game-character.sqlite'),
  autoSync: z.boolean().default(true),
  profileDir: z.string().default(''),
  apiToken: z.string().default(''),
  allowAnonymous: z.boolean().default(false),
  browserSessionAuth: z.boolean().default(false),
  kernelDatabaseFile: z.string().default('game-kernel.sqlite'),
})

/** The character service. 角色服务。 */
export class GameCharacterService extends Service {
  /** The host ORM connection is the hard dependency. 宿主 ORM 连接是硬依赖。 */
  static inject = ['verenOrm'] as const
  /** The plugin configuration schema. 插件配置 schema。 */
  static Config = Config

  private bookValue: CharacterBook | undefined
  private studiosValue: StudioBook | undefined
  private marketValue: GameMarket | undefined
  private assetsValue: AssetBook | undefined
  private metricsValue: RunMetricBook | undefined
  private browserSecret: Buffer | undefined
  private readonly settings: Config

  /**
   * @param ctx - the owning context.
   * @param config - the plugin configuration, filled with defaults.
   */
  constructor(ctx: Context, config: Partial<Config> = {}) {
    super(ctx, name)
    this.settings = {
      databaseFile: config.databaseFile ?? 'game-character.sqlite',
      autoSync: config.autoSync ?? true,
      profileDir: config.profileDir ?? resolve(process.env['DSH_HOME'] ?? process.cwd(), 'profiles/web/node_modules'),
      apiToken: config.apiToken ?? '',
      allowAnonymous: config.allowAnonymous ?? false,
      browserSessionAuth: config.browserSessionAuth ?? false,
      kernelDatabaseFile: config.kernelDatabaseFile ?? 'game-kernel.sqlite',
    }
  }

  /**
   * Whether one write may proceed: a matching operator token, or — when enabled —
   * a live DSH browser-session cookie from the same authority.
   * @param token - the `x-game-token` header value.
   * @param headers - the request headers.
   * @param secure - whether the listener serves TLS.
   * @returns true only for an accepted identity.
   */
  authorize(token: string | undefined, headers: HeaderMap, secure: boolean): boolean {
    if (this.settings.allowAnonymous) return true
    if (this.settings.apiToken !== '' && token === this.settings.apiToken) return true
    if (!this.settings.browserSessionAuth || this.browserSecret === undefined) return false
    return verifyBrowserRequest({ headers, secure }, this.browserSecret)
  }

  /** The starter content every deployment begins from. 每个部署的初始内容。 */
  catalog(): StarterCatalog {
    return STARTER_CATALOG
  }

  /** The character book. 角色簿。 */
  get book(): CharacterBook {
    if (this.bookValue === undefined) throw new Error('game-character: the service is not initialised')
    return this.bookValue
  }

  /** The studio and contract book. 工作室与合同簿。 */
  get studios(): StudioBook {
    if (this.studiosValue === undefined) throw new Error('game-character: the service is not initialised')
    return this.studiosValue
  }

  /** The player market. 玩家市场。 */
  get market(): GameMarket {
    if (this.marketValue === undefined) throw new Error('game-character: the service is not initialised')
    return this.marketValue
  }

  /** The capability asset book. 能力资产簿。 */
  get assets(): AssetBook {
    if (this.assetsValue === undefined) throw new Error('game-character: the service is not initialised')
    return this.assetsValue
  }

  /** The run-metrics book. 运行指标簿。 */
  get metrics(): RunMetricBook {
    if (this.metricsValue === undefined) throw new Error('game-character: the service is not initialised')
    return this.metricsValue
  }

  /** Pick the connection, build the book and mount the JSON surface. 选择连接、构造角色簿并挂载 JSON 面。 */
  protected async [Service.init](): Promise<void> {
    const shared = this.ctx.verenOrm.dataSource
    const source = await this.connection(shared)
    this.bookValue = new CharacterBook(source, Date.now, new LocalInstallRegistry(this.settings.profileDir))
    this.studiosValue = new StudioBook(source, this.bookValue.wallet)
    this.marketValue = new GameMarket(source, this.bookValue.wallet)
    this.assetsValue = new AssetBook(source)
    this.metricsValue = new RunMetricBook(source)
    await this.repairMetricOwners()
    await this.bookValue.seedQuests()
    await this.bookValue.fundTreasury()
    if (this.settings.allowAnonymous) {
      this.ctx.logger.warn('game-character: anonymous writes are enabled (explicit insecure dev mode)')
    }
    if (this.settings.browserSessionAuth) this.watchBrowserSecret()
    this.ctx.inject(['webServer'], injected => {
      const dispose = mountCharacterHttp(injected, this)
      return () => { dispose() }
    })
  }

  /** Attribute legacy metric rows through the kernel's goal owners. 通过内核目标创建者回填历史指标行。 */
  private async repairMetricOwners(): Promise<void> {
    if (this.settings.kernelDatabaseFile === '' || this.metricsValue === undefined) return
    const file = isAbsolute(this.settings.kernelDatabaseFile)
      ? this.settings.kernelDatabaseFile
      : resolve(process.env['DSH_HOME'] ?? process.cwd(), this.settings.kernelDatabaseFile)
    const changed = await backfillMetricOwners(this.metricsValue, file)
    if (changed > 0) this.ctx.logger.info(`game-character: attributed ${String(changed)} legacy metric row(s)`)
  }

  /** Load the host browser-session signing secret and refresh it on record changes. 读取宿主浏览器会话签名密钥，并在记录变更时刷新。 */
  private watchBrowserSecret(): void {
    this.ctx.inject(['credentials'], injected => {
      const key = credentialKey('client-connection', 'browser-session')
      const load = async (): Promise<void> => {
        try {
          this.browserSecret = readBrowserSecret(await injected.credentials.readRecord(key))
          if (this.browserSecret === undefined) this.ctx.logger.warn('game-character: browser-session record is missing; browser cookie auth stays off')
        } catch (error: unknown) {
          this.ctx.logger.warn(`game-character: cannot read the browser-session secret: ${String(error)}`)
        }
      }
      void load()
      return this.ctx.on('credentials/record-updated', updated => {
        if (updated === key) void load()
      })
    })
  }

  /** Use the shared source when complete, else open the service's own file. 共享源完整时复用它，否则打开自有文件。 */
  private async connection(shared: DataSource): Promise<DataSource> {
    if (this.missingEntities(shared).length === 0) return shared
    const filename = isAbsolute(this.settings.databaseFile)
      ? this.settings.databaseFile
      : resolve(process.env['DSH_HOME'] ?? process.cwd(), this.settings.databaseFile)
    const own = new DataSource({
      type: 'sqlite', filename, entities: [...CHARACTER_ENTITIES], synchronize: this.settings.autoSync,
    })
    await own.initialize()
    this.ctx.effect(() => async () => { await own.destroy() }, 'game-character:owned-database')
    return own
  }

  /** List the character tables a source does not carry. 列出数据源缺少的角色表。 */
  private missingEntities(source: DataSource): readonly string[] {
    const schemas = [
      CharacterSchema, ProficiencySchema, SkillSchema, EquipmentSchema, InventorySchema, QuestSchema, QuestStateSchema,
      WalletAccountSchema, WalletTransactionSchema, WalletEntrySchema,
      StudioSchema, StudioMemberSchema, ContractSchema, ListingSchema,
      AssetSchema, AssetRevisionSchema, AssetUsageSchema,
      StudioAssetSchema, StudioDecisionSchema, StudioCapabilitySchema, ProjectSchema, RunMetricSchema, WorkSchema,
    ]
    const missing: string[] = []
    for (const schema of schemas) {
      try {
        source.getMetadata(schema)
      } catch {
        missing.push(schema.name)
      }
    }
    return missing
  }
}
