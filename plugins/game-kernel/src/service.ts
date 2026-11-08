/**
 * The kernel service: one `ctx.gameKernel` over either the host's shared data
 * source or its own SQLite file.
 *
 * It exposes the kernel and nothing else. Real execution is injected by the host
 * through `tick(worker)` and `verify(runId, verifier)`, so this service never
 * calls a model, never installs a plugin and never moves money.
 *
 * 内核服务：要么建在宿主共享数据源上，要么建在自己的 SQLite 文件上，暴露一个 `ctx.gameKernel`。
 *
 * 它只暴露内核。真实执行由宿主通过 `tick(worker)` 与 `verify(runId, verifier)` 注入，因此本服务
 * 从不调用模型、不安装插件、不移动资金。
 *
 * @module @veren/game-kernel/service
 */

import { Service, type Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {} from '@veren/orm/cordis'
import type { DataSource } from '@veren/orm'
import { DEFAULT_KERNEL_SETTINGS, missingKernelEntities, openKernelDatabase, type KernelSettings } from './database.ts'
import { GameKernel } from './kernel.ts'
import type { KernelConfig } from './types.ts'

/** The service name, also the property it occupies on `ctx`. 服务名，也是它在 `ctx` 上占用的属性。 */
export const name = 'gameKernel'

/** The kernel configuration schema. 内核配置 schema。 */
export interface Config {
  /** How long a lease stays valid. 租约有效期。 */
  readonly leaseMs: number
  /** How many attempts one run may accumulate. 一次运行允许的尝试次数。 */
  readonly maxAttempts: number
  /** SQLite file used when the shared source carries no kernel entities. 共享源没有内核实体的自有文件。 */
  readonly databaseFile: string
  /** Whether to synchronise the kernel tables on activation. 激活时同步内核表。 */
  readonly autoSync: boolean
  /** The first retry backoff in millis. 首次重试退避（毫秒）。 */
  readonly backoffMs: number
  /** The cap a retry backoff may reach. 重试退避上限。 */
  readonly maxBackoffMs: number
}

/** The schema the Loader validates. Loader 校验的 schema。 */
export const Config: z<Config> = z.object({
  leaseMs: z.number().min(1_000).default(DEFAULT_KERNEL_SETTINGS.leaseMs),
  maxAttempts: z.number().min(1).default(DEFAULT_KERNEL_SETTINGS.maxAttempts),
  databaseFile: z.string().default(DEFAULT_KERNEL_SETTINGS.databaseFile),
  autoSync: z.boolean().default(DEFAULT_KERNEL_SETTINGS.autoSync),
  backoffMs: z.number().min(0).default(DEFAULT_KERNEL_SETTINGS.backoffMs),
  maxBackoffMs: z.number().min(0).default(DEFAULT_KERNEL_SETTINGS.maxBackoffMs),
})

/** The kernel service. 内核服务。 */
export class GameKernelService extends Service {
  /** The host ORM connection is the one hard dependency. 宿主 ORM 连接是唯一硬依赖。 */
  static inject = ['verenOrm'] as const
  /** The plugin configuration schema. 插件配置 schema。 */
  static Config = Config

  private readonly settings: KernelSettings
  private kernelValue: GameKernel | undefined

  /**
   * @param ctx - the owning context.
   * @param config - the plugin configuration, filled with defaults.
   */
  constructor(ctx: Context, config: Partial<Config> = {}) {
    super(ctx, name)
    this.settings = {
      leaseMs: config.leaseMs ?? DEFAULT_KERNEL_SETTINGS.leaseMs,
      maxAttempts: config.maxAttempts ?? DEFAULT_KERNEL_SETTINGS.maxAttempts,
      databaseFile: config.databaseFile ?? DEFAULT_KERNEL_SETTINGS.databaseFile,
      autoSync: config.autoSync ?? DEFAULT_KERNEL_SETTINGS.autoSync,
      backoffMs: config.backoffMs ?? DEFAULT_KERNEL_SETTINGS.backoffMs,
      maxBackoffMs: config.maxBackoffMs ?? DEFAULT_KERNEL_SETTINGS.maxBackoffMs,
    }
  }

  /** The kernel; reading it before activation is a programming fault. 内核；激活前读取是编程故障。 */
  get kernel(): GameKernel {
    if (this.kernelValue === undefined) throw new Error('game-kernel: the service is not initialised')
    return this.kernelValue
  }

  /** The resolved settings, for diagnostics. 供诊断读取的已解析配置。 */
  get settingsValue(): KernelSettings {
    return this.settings
  }

  /** Pick the connection, then build the kernel. 选择连接并构造内核。 */
  protected async [Service.init](): Promise<void> {
    const shared = this.ctx.verenOrm.dataSource
    const source = await this.connection(shared)
    this.kernelValue = new GameKernel(source, {
      leaseMs: this.settings.leaseMs, maxAttempts: this.settings.maxAttempts,
      backoffMs: this.settings.backoffMs, maxBackoffMs: this.settings.maxBackoffMs,
    })
  }

  /**
   * Use the shared source when it already carries the kernel entities; otherwise
   * open the service's own file and own its lifetime.
   * @param shared - the host data source.
   * @returns the source the kernel runs on.
   */
  private async connection(shared: DataSource): Promise<DataSource> {
    if (missingKernelEntities(shared).length === 0) return shared
    const own = await openKernelDatabase(this.settings)
    this.ctx.effect(() => async () => { await own.destroy() }, 'game-kernel:owned-database')
    return own
  }
}

/** The dependency-free config surface. 无依赖的配置面。 */
export type { KernelConfig }
