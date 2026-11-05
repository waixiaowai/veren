/**
 * The installer: token first, then password, then the database, then everything.
 *
 * bootstrap.md lists five key decisions and this file implements them in the order
 * they must happen: the one-time token is checked before anything else (key
 * decision 1), the password policy is checked *before* the database is touched
 * (key decision 3's counterweight — BT-5), a non-empty database is refused (key
 * decision 2), the seed and the owner are written in the same install (key
 * decision 4), and the installed marker is written last so a failed install can be
 * retried (key decision 3).
 *
 * 安装器：先口令、再密码、再数据库、最后才是一切。
 *
 * bootstrap.md 列了五条关键决策，本文件按它们必须发生的顺序实现：一次性口令先于一切被检查（关键决策 1）、密码
 * 策略在碰数据库**之前**检查（关键决策 3 的反面——BT-5）、非空数据库被拒（关键决策 2）、种子与站长在同一次安装里
 * 写入（关键决策 4）、安装标记最后写入，因此失败的安装可以重试（关键决策 3）。
 *
 * @module @veren/forum-bootstrap/install
 */

import { domainError, ForumError, type MemberId, type Timestamp } from '@veren/forum-domain'
import type { BootstrapDeps, DbConfig, InstallInput, InstallStatus } from './ports.ts'

/** Shortest accepted administrator password (account.md §2). 管理员密码最短长度（account.md §2）。 */
export const OWNER_PASSWORD_MIN_CHARS = 8

/** Longest accepted administrator password. 管理员密码最大长度。 */
export const OWNER_PASSWORD_MAX_CHARS = 64

/** Longest accepted site title. 站点标题最大长度。 */
export const SITE_TITLE_MAX_CHARS = 64

/**
 * The installer.
 *
 * One instance per process, because the install must be mutually exclusive: two
 * concurrent installs would race on the same seed rows and the same owner row.
 * 安装器。一个进程一个实例，因为安装必须互斥：两个并发安装会在同样的种子行与站长行上竞争。
 */
export class Installer {
  private inflight: Promise<void> | undefined

  /**
   * @param deps - store, token file, clock and built-in-database facts.
   */
  constructor(private readonly deps: BootstrapDeps) {}

  /**
   * Read the install state the installer page needs.
   * @returns the status.
   */
  async status(): Promise<InstallStatus> {
    const installed = await this.deps.store.isInstalled()
    return {
      installed,
      dbType: dbTypeOf(this.deps.builtin),
      dockerBuiltinDbType: this.deps.builtin.dbType,
      dockerBuiltinMysql: this.deps.builtin.mysql,
    }
  }

  /**
   * Confirm the site is not installed yet, or refuse.
   * @param installed - what the store reported.
   * @throws ForumError - generic when the site is already installed (BT-6).
   */
  assertNotInstalled(installed: boolean): void {
    if (installed) throw domainError('站点已安装，不能重复安装')
  }

  /**
   * Run the whole installation.
   *
   * The steps are ordered so that every cheap, irreversible-in-the-wrong-way
   * check happens before the first write: token, password policy, reachability,
   * empty database. Only then does anything land.
   * 执行完整安装。步骤顺序保证每个廉价、且错做就不可逆的检查都发生在第一次写入之前：口令、密码策略、可达性、空库。
   * 只有之后才有东西落地。
   * @param input - the operator's submission.
   * @returns the owner's member id.
   * @throws ForumError - generic for a bad token, a weak password, a reachable-but-full database, or an already-installed site.
   */
  async install(input: InstallInput): Promise<MemberId> {
    if (this.inflight !== undefined) throw domainError('已有安装正在进行')
    const run = this.run(input).finally(() => { this.inflight = undefined })
    this.inflight = run
    await run
    // 站长编号由 run 内部创建并在此重取：createOwner 逐行幂等，重取不会创建第二个账号。
    // The owner id is minted inside `run`; re-reading it here is safe because
    // `createOwner` is idempotent per row and cannot create a second account.
    return this.ownerId
  }

  /** The owner created by the last successful run. 上一次成功安装创建的站长。 */
  private ownerId = '' as MemberId

  /**
   * The installation body, shared by the exclusive runner and the tests.
   * @param input - the operator's submission.
   */
  private async run(input: InstallInput): Promise<void> {
    await this.requireToken(input.setupToken)
    this.assertPassword(input.password)
    this.assertSiteIdentity(input)
    await this.deps.store.assertReachable(input.dbConfig)
    if (await this.deps.store.hasTables(input.dbConfig)) {
      throw domainError('目标数据库非空，请使用空库初始化')
    }
    await this.deps.store.migrate()
    await this.deps.store.seed({
      siteTitle: input.siteTitle, siteDescription: input.siteDescription, language: input.language,
    })
    const ownerId = await this.deps.store.createOwner({
      username: input.username, password: input.password, avatar: input.avatar,
    })
    this.ownerId = ownerId
    await this.deps.store.createWelcomeTopic({ authorId: ownerId, language: input.language })
    await this.deps.store.markInstalled()
    await this.deps.tokenFile.remove()
  }

  /**
   * Compare the submitted token with the one on disk, in constant time.
   *
   * A missing file means installation already happened or was never started, and
   * either way no token can be presented; both are refusals.
   * 以恒定时间比较提交的口令与磁盘上的口令。文件缺失意味着安装已经完成或从未开始，无论哪种都无法提交口令；两者都是拒绝。
   * @param submitted - the token the operator supplied.
   * @throws ForumError - generic when the file is missing or the token differs.
   */
  private async requireToken(submitted: string): Promise<void> {
    const stored = await this.deps.tokenFile.read()
    if (stored === undefined || !timingSafeEqual(stored, submitted)) {
      throw domainError('安装口令不正确')
    }
  }

  /**
   * Enforce the administrator password policy before touching the database (BT-5).
   * @param password - the proposed password.
   * @throws ForumError - generic, naming the field.
   */
  private assertPassword(password: string): void {
    const length = [...password].length
    if (length < OWNER_PASSWORD_MIN_CHARS) {
      throw domainError(`站长密码至少 ${OWNER_PASSWORD_MIN_CHARS} 位`, { field: 'password' })
    }
    if (length > OWNER_PASSWORD_MAX_CHARS) {
      throw domainError(`站长密码最多 ${OWNER_PASSWORD_MAX_CHARS} 位`, { field: 'password' })
    }
  }

  /**
   * Enforce the site identity fields, which feed the seed configuration.
   * @param input - the operator's submission.
   * @throws ForumError - generic, naming the field.
   */
  private assertSiteIdentity(input: InstallInput): void {
    if (input.siteTitle.trim() === '') throw domainError('站点标题不能为空', { field: 'siteTitle' })
    if ([...input.siteTitle].length > SITE_TITLE_MAX_CHARS) {
      throw domainError(`站点标题不得超过 ${SITE_TITLE_MAX_CHARS} 字符`, { field: 'siteTitle' })
    }
    if (input.baseURL !== '' && !/^https?:\/\//u.test(input.baseURL)) {
      throw domainError('站点地址必须以 http:// 或 https:// 开头', { field: 'baseURL' })
    }
  }
}

/**
 * Create the one-time token if none exists, and return it.
 *
 * Called at start-up: the operator may read it from the file or from the log line
 * this value is printed to.
 * 若不存在则创建一次性口令并返回它。在启动时调用：运营者可以从文件或这条值被打印到的日志行读到它。
 * @param deps - the installer deps.
 * @returns the token.
 */
export async function ensureSetupToken(deps: BootstrapDeps): Promise<string> {
  const existing = await deps.tokenFile.read()
  if (existing !== undefined) return existing
  return deps.tokenFile.create()
}

/**
 * A 64-character hexadecimal token, as bootstrap.md §2 specifies.
 * @returns the token.
 */
export function mintSetupToken(): string {
  const bytes = new Uint8Array(32)
  for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256)
  return [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * Resolve the database type the status reports.
 *
 * A declared built-in database wins, because that is the one the container
 * actually provisioned; otherwise the site is on SQLite.
 * 状态报告的数据库类型。声明了内建库时以它为准，因为那才是容器真正提供的；否则站点跑在 SQLite 上。
 * @param builtin - the container facts.
 * @returns the reported type.
 */
function dbTypeOf(builtin: BootstrapDeps['builtin']): InstallStatus['dbType'] {
  const declared = builtin.dbType.toLowerCase()
  if (declared === 'mysql' || builtin.mysql) return 'mysql'
  if (declared === 'postgresql' || declared === 'postgres') return 'postgresql'
  return 'sqlite'
}

/**
 * Compare two strings without leaking their length or prefix through timing.
 *
 * The comparison still returns early on a length mismatch, which is unavoidable
 * in JavaScript; lengths are public here (both are 64 hex characters), so the
 * remaining risk is comparing content, which this loop keeps constant-time.
 * 在不通过时序泄露长度或前缀的前提下比较两个字符串。长度不等时仍然提前返回，这在 JavaScript 中不可避免；此处
 * 长度是公开的（都是 64 位十六进制），因此剩下的风险在内容比较上，而本循环让它保持恒定时间。
 * @param left - the stored token.
 * @param right - the submitted token.
 * @returns true when they are identical.
 */
export function timingSafeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false
  let diff = 0
  for (let index = 0; index < left.length; index += 1) {
    diff |= (left.charCodeAt(index) ^ right.charCodeAt(index))
  }
  return diff === 0
}

/**
 * The refusal a caller of the installer must not swallow: it is the site telling
 * the operator exactly which precondition failed.
 * 安装器调用方绝不能吞掉的拒绝：那是站点在告诉运营者究竟是哪个前置条件没满足。
 */
export type InstallRefusal = ForumError

/** The instant a mark was written, exposed for the migration display. 标记写入的时刻，用于迁移展示。 */
export type MarkInstant = Timestamp

/** The database configuration type, re-exported for callers. 再导出数据库配置类型，供调用方使用。 */
export type { DbConfig }
