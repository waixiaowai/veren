/**
 * The bootstrap module's seams: the install marker, the one-time token file, the
 * migration marker, the seed writer and the administrator factory.
 *
 * Each seam is narrow on purpose. The token file is a *file* seam rather than a
 * row in the database because bootstrap.md's whole premise is that the database
 * may not exist yet — a token living in the database cannot protect the step that
 * creates the database.
 *
 * 安装模块的接缝：安装标记、一次性口令文件、迁移标记、种子写入器与管理员工厂。
 *
 * 每个接缝都刻意窄。口令是**文件**接缝而不是数据库行，因为 bootstrap.md 的全部前提是数据库可能还不存在——
 * 住在数据库里的口令保护不了创建数据库那一步。
 *
 * @module @veren/forum-bootstrap/ports
 */

import type { MemberId, Timestamp } from '@veren/forum-domain'

/** The install state the gate and the installer page read (api.md §2.1). 安装闸门与安装页读取的状态（api.md §2.1）。 */
export interface InstallStatus {
  readonly installed: boolean
  readonly dbType: 'mysql' | 'postgresql' | 'sqlite'
  /** The container's built-in database type, when one is declared. 声明了内建库时的内建类型。 */
  readonly dockerBuiltinDbType: string
  /** Whether the container declared a built-in MySQL. 容器是否声明了内建 MySQL。 */
  readonly dockerBuiltinMysql: boolean
}

/** A database connection the operator proposes (bootstrap.md §3). 运营者提议的数据库连接（bootstrap.md §3）。 */
export interface DbConfig {
  readonly type: 'mysql' | 'postgresql' | 'sqlite'
  readonly host?: string | undefined
  readonly port?: string | undefined
  readonly database?: string | undefined
  readonly username?: string | undefined
  readonly password?: string | undefined
}

/** What the operator submits to install (bootstrap.md §3). 运营者提交的安装请求（bootstrap.md §3）。 */
export interface InstallInput {
  readonly siteTitle: string
  readonly siteDescription: string
  readonly baseURL: string
  readonly dbConfig: DbConfig
  readonly username: string
  readonly password: string
  readonly avatar: string
  readonly language: 'zh-CN' | 'en-US'
  /** The one-time token read from the file or the start-up log. 从文件或启动日志读出的一次性口令。 */
  readonly setupToken: string
}

/** One applied migration (data.md §7). 一条已执行的迁移（data.md §7）。 */
export interface MigrationMark {
  readonly version: string
  readonly success: boolean
  readonly errorInfo: string
  readonly retryCount: number
  readonly at: Timestamp
}

/** The installer's durable state. 安装器的持久状态。 */
export interface BootstrapStore {
  /**
   * Whether the site finished installing.
   * @returns true once the installed marker exists.
   */
  isInstalled(): Promise<boolean>
  /**
   * Write the installed marker. Called exactly once, at the very end.
   * 写入安装标记。只在最后调用一次。
   */
  markInstalled(): Promise<void>
  /**
   * Whether the target database already holds tables.
   *
   * Install refuses a non-empty database (bootstrap.md key decision 2), so this
   * is the check that stops an operator from initialising over production data.
   * 目标数据库是否已有表。安装拒绝非空库（bootstrap.md 关键决策 2），因此这是阻止运营者在生产数据上初始化的检查。
   * @param config - the proposed connection.
   * @returns true when it holds at least one table.
   */
  hasTables(config: DbConfig): Promise<boolean>
  /**
   * Confirm the database is reachable, before anything is written.
   * @param config - the proposed connection.
   */
  assertReachable(config: DbConfig): Promise<void>
  /**
   * Run every pending migration in order, recording each one.
   * @returns the migrations that ran, in order.
   */
  migrate(): Promise<readonly MigrationMark[]>
  /**
   * Read the recorded migrations, so a retry can resume instead of restarting.
   * @returns the recorded marks.
   */
  migrations(): Promise<readonly MigrationMark[]>
  /**
   * Write the seed data: roles, permissions, categories, levels, badges, tasks,
   * configuration. Idempotent per row so a retried install does not double them.
   * 写入种子数据：角色、权限、节点、等级、徽章、任务、配置。逐行幂等，因此重试安装不会重复。
   * @param options - the operator's site identity and language.
   */
  seed(options: { readonly siteTitle: string; readonly siteDescription: string; readonly language: InstallInput['language'] }): Promise<void>
  /**
   * Create the owner account, or bind the existing one, and give it the owner role.
   * @param options - the credentials and the role to grant.
   * @returns the owner's member id.
   */
  createOwner(options: { readonly username: string; readonly password: string; readonly avatar: string }): Promise<MemberId>
  /**
   * Write the welcome topic so the site is not empty on first visit.
   * @param options - the author and the language to write it in.
   * @returns the created topic's id.
   */
  createWelcomeTopic(options: { readonly authorId: MemberId; readonly language: InstallInput['language'] }): Promise<string>
}

/** The one-time token file. 一次性口令文件。 */
export interface SetupTokenFile {
  /**
   * Read the token, or `undefined` when the file does not exist.
   * @returns the token.
   */
  read(): Promise<string | undefined>
  /**
   * Create the file with a freshly generated token and return it.
   *
   * Called at first start when no token exists; the caller logs it so an operator
   * with filesystem access to the host can read it from either place.
   * 用新生成的口令创建文件并返回它。首次启动且文件不存在时调用；调用方把它打进日志，因此能访问宿主文件系统的运营者
   * 可以从任一处读到它。
   * @returns the token.
   */
  create(): Promise<string>
  /**
   * Delete the file, making the token single-use forever.
   */
  remove(): Promise<void>
}

/** The seams the installer needs. 安装器所需的接缝。 */
export interface BootstrapDeps {
  readonly store: BootstrapStore
  readonly tokenFile: SetupTokenFile
  /** Current epoch milliseconds. 当前毫秒时间戳。 */
  readonly now: () => Timestamp
  /** Generate a 64-character hexadecimal token. 生成 64 位十六进制口令。 */
  readonly mintToken: () => string
  /** Whether a container declared a built-in database, and which. 容器是否声明了内建数据库及其类型。 */
  readonly builtin: { readonly dbType: string; readonly mysql: boolean }
}
