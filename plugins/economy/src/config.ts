/**
 * The plugin's configuration: the few economy facts that vary per deployment.
 *
 * Everything the design calls a policy parameter lives here rather than as a
 * hardcoded constant, because the host must be able to change a fee without a
 * release. The defaults are the design's starting values and are explicitly
 * marked as unvalidated — a deployment calibrates them by simulation.
 *
 * 插件配置：每个部署会变化的经济事实。
 *
 * 设计称为策略参数的一切都住在这里而不是硬编码常量，因为宿主必须能改费率而不发版。默认值
 * 是设计的起始值，并明确标注未经验证——部署通过仿真来校准它们。
 *
 * @module @veren/economy/config
 */

import z from '@deepseek-ai/schemastery'

/** The economy plugin configuration. 经济插件配置。 */
export interface EconomyConfig {
  /** The one-time budget a new controlling subject receives, in VC. 新控制主体获得的一次性预算（VC）。 */
  readonly starterBudget: number
  /** The platform rate charged on every purchase, in basis points. 每笔购买收取的平台费率（基点）。 */
  readonly marketFeeBps: number
  /** The non-refundable review fee of one production order, in VC. 一张生产单不可退的审核费（VC）。 */
  readonly craftReviewFee: number
  /** Whether the plugin synchronises the economy tables on activation. 插件激活时是否同步经济表。 */
  readonly autoSync: boolean
  /** Whether the plugin refuses to activate when the shared data source lacks its entities and no own database is configured. 共享数据源缺实体、且未配置自有数据库时，是否拒绝激活。 */
  readonly requireEntities: boolean
  /**
   * The SQLite file the service opens itself when the shared `verenOrm` data source was not
   * constructed with the economy entities; an empty string means "never open one".
   *
   * A profile's ORM row can only declare driver options, not entity objects, so a profile install
   * has no way to put the economy tables on the shared connection. The service then opens this file
   * itself, resolved against `DSH_HOME` when set. An embedder that builds the data source with
   * `ECONOMY_ENTITIES` — the host tests, another bundle — keeps the shared connection instead.
   *
   * 宿主共享数据源没有用经济实体构造时，服务自己打开的 SQLite 文件；空串表示绝不自开。
   *
   * profile 的 ORM 行只能声明驱动选项、无法声明实体对象，因此 profile 安装无法把经济表放到共享连接上。服务这时
   * 自己打开这个文件，有 `DSH_HOME` 时按它解析。用 `ECONOMY_ENTITIES` 构造数据源的嵌入方（宿主测试、其他组合包）
   * 仍然共用那条连接。
   */
  readonly databaseFile: string
  /**
   * Whether the read-only founder view is mounted (`GET /economy/api/operator`).
   * It exposes every account and aggregate but can never move money; each read is
   * audited. Local single-tenant deployments keep it on; a shared deployment should
   * turn it off at the host boundary.
   *
   * 是否挂载只读的创始人视图（`GET /economy/api/operator`）。它暴露全部账户与聚合，但永远不能移动资金，
   * 且每次读取都留审计。本地单租户部署保持开启；共享部署应在宿主层关闭。
   */
  readonly operatorView: boolean
}

/** Schema with every default resolved, so the operator sees what will apply. 每个默认值都解析出来，运营者看到的就是生效值。 */
export const Config: z<EconomyConfig> = z.object({
  starterBudget: z.number().min(0).default(1_000),
  marketFeeBps: z.number().min(0).max(10_000).default(200),
  craftReviewFee: z.number().min(0).default(20),
  autoSync: z.boolean().default(true),
  requireEntities: z.boolean().default(true),
  databaseFile: z.string().default('economy.sqlite'),
  operatorView: z.boolean().default(true),
})

/** The defaults, usable when a caller composes the service directly. 直接组合服务时使用的默认值。 */
export const DEFAULT_ECONOMY_CONFIG: EconomyConfig = {
  starterBudget: 1_000,
  marketFeeBps: 200,
  craftReviewFee: 20,
  autoSync: true,
  requireEntities: true,
  databaseFile: 'economy.sqlite',
  operatorView: true,
}

/**
 * Fill a partial configuration with the defaults.
 * @param input - what the caller supplied.
 * @returns a complete configuration.
 */
export function normalizeConfig(input: Partial<EconomyConfig> = {}): EconomyConfig {
  return {
    starterBudget: input.starterBudget ?? DEFAULT_ECONOMY_CONFIG.starterBudget,
    marketFeeBps: input.marketFeeBps ?? DEFAULT_ECONOMY_CONFIG.marketFeeBps,
    craftReviewFee: input.craftReviewFee ?? DEFAULT_ECONOMY_CONFIG.craftReviewFee,
    autoSync: input.autoSync ?? DEFAULT_ECONOMY_CONFIG.autoSync,
    requireEntities: input.requireEntities ?? DEFAULT_ECONOMY_CONFIG.requireEntities,
    databaseFile: input.databaseFile ?? DEFAULT_ECONOMY_CONFIG.databaseFile,
    operatorView: input.operatorView ?? DEFAULT_ECONOMY_CONFIG.operatorView,
  }
}
