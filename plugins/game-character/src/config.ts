/**
 * The character service configuration: the schema the Loader validates and the
 * defaults a deployment starts from. It lives outside `service.ts` so the service
 * class itself stays within the file-size rule; callers still import it from the
 * package root.
 *
 * 角色服务配置：Loader 校验的 schema 与部署起始默认值。它放在 `service.ts` 之外，使服务类本身不超文件行数
 * 规则；调用方仍从包根导入同一份配置。
 *
 * @module @veren/game-character/config
 */

import z from '@deepseek-ai/schemastery'

/** The character service configuration. 角色服务配置。 */
export interface Config {
  /** SQLite file used when the shared source carries no character tables. 共享源没有角色表时使用的自有文件。 */
  readonly databaseFile: string
  /** Whether to synchronise the character tables on activation. 激活时是否同步角色表。 */
  readonly autoSync: boolean
  /**
   * Profile node_modules the old equipment install check read. The equipment economy was retired
   * in Phase C2, so nothing reads this any more; it stays accepted for old deployment configs.
   * 旧装备安装校验读取的 profile node_modules。装备经济已在 Phase C2 退役，因此已无人读取此值；它仍被接受，
   * 以兼容旧部署配置。
   * @deprecated no install check remains 已无安装校验
   */
  readonly profileDir: string
  /** Token an operator presents for scripted writes; empty refuses every operator write. 脚本写入使用的操作者令牌；为空则拒绝一切操作者写入。 */
  readonly operatorToken: string
  /** Accept the DSH shell's authenticated browser cookie for writes. 接受 DSH 外壳已认证的浏览器 Cookie 写入。 */
  readonly browserSessionAuth: boolean
  /** Kernel SQLite file used to attribute legacy metric rows; empty skips the repair. 用于回填历史指标的内核库文件；为空则跳过。 */
  readonly kernelDatabaseFile: string
  /** Where published-version snapshots are copied; empty means `<dirname(databaseFile)>/plugin-snapshots`. 已发布版本快照的拷贝位置；为空表示 `<dirname(databaseFile)>/plugin-snapshots`。 */
  readonly snapshotDir: string
}

/** The schema the Loader validates. Loader 校验的 schema。 */
export const Config: z<Config> = z.object({
  databaseFile: z.string().default('game-character.sqlite'),
  autoSync: z.boolean().default(true),
  profileDir: z.string().default(''),
  operatorToken: z.string().default(''),
  browserSessionAuth: z.boolean().default(false),
  kernelDatabaseFile: z.string().default('game-kernel.sqlite'),
  snapshotDir: z.string().default(''),
})
