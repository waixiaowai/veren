/**
 * The installer's SQL seams, and the one place they are wired to the site.
 *
 * `@veren/forum-bootstrap` asks for a `BootstrapStore`; this module answers it from
 * the data source the forum already opened. Keeping the adapter here — rather than
 * inside the bootstrap package — is what lets bootstrap stay a pure rule set with no
 * knowledge of tables, and lets this file be read as a list of "how each step lands".
 *
 * 安装器的 SQL 接缝，以及把它们接到站点上的唯一位置。
 *
 * `@veren/forum-bootstrap` 要求一个 `BootstrapStore`；本模块用论坛已经打开的数据源回答它。把适配器放在这里——而不是
 * 放进 bootstrap 包——正是让 bootstrap 保持一套不懂表的纯规则、并让本文件读起来像「每一步如何落地」的清单的原因。
 *
 * @module @veren/forum/installer-store
 */

import type { DataSource, EntityManager } from '@veren/orm'
import type { BootstrapStore, DbConfig, MigrationMark, SetupTokenFile } from '@veren/forum-bootstrap'
import { bindOwner, seedSite, seedWelcomeTopic } from './installer.ts'

/**
 * Entity names the ORM resolves to the site's tables.
 *
 * The entity manager takes a **string target as the metadata name** and then queries
 * the physical table from the schema; passing `members` instead of `Member` throws
 * `EntityMetadataNotFoundError`, which is how the first real install failed. These
 * constants exist so that mapping is written once, not guessed per call site.
 * ORM 解析到站点各表的实体名。entity manager 把**字符串目标当作元数据名**，再从 schema 查出物理表；传 `members`
 * 而不是 `Member` 会抛 `EntityMetadataNotFoundError`——第一次真实安装就是这样失败的。这些常量让那份映射只写一次，
 * 而不是每个调用点各猜一遍。
 */
const ENTITY = {
  member: 'Member',
  topic: 'Topic',
  article: 'Article',
  comment: 'Comment',
  config: 'SysConfig',
} as const

/** The marker that says the site finished installing. 表示站点安装完成的标记。 */
const INSTALL_MARKER_TABLE = ENTITY.config

/** The marker key inside the configuration table. 配置表里的标记键。 */
const INSTALL_MARKER_KEY = 'sys.installed'

/** The tables that hold content, whose rows make a database "non-empty". 承载内容的表，其行数决定数据库是否「非空」。 */
const CONTENT_ENTITIES: readonly string[] = [ENTITY.member, ENTITY.topic, ENTITY.article, ENTITY.comment]

/**
 * Build the bootstrap store over the site's data source.
 * 在站点的数据源之上构建 bootstrap 存储。
 * @param options - the data source and the clock.
 * @returns the store the installer consumes.
 */
export function createBootstrapStore(options: {
  readonly source: () => DataSource | undefined
  readonly now: () => number
}): BootstrapStore {
  const manager = managerAccessor(options.source)
  return {
    isInstalled: async () => await markerExists(manager()),
    markInstalled: async () => { await writeMarker(manager(), options.now()) },
    // 空库校验看的是**站点自己的数据**，不是表：表由数据源在启动时建出（`synchronize`），把它们算进「非空」会让
    // 这个站点永远装不上。真正该拒绝的是「已经有内容」，因为那说明这个库属于另一个站点。
    // The empty-database check looks at the site's own *data*, not at tables: the tables
    // are created at open time by `synchronize`, and counting them would make this site
    // permanently uninstallable. What must be refused is existing *content*, because that
    // means the database belongs to another site.
    hasTables: async (_config: DbConfig) => await contentCount(manager()) > 0,
    assertReachable: async () => {
      // 可达性就是「这些表真的存在」。连接在服务 init 时已建立并初始化过，因此一次查询足以确认 schema 就位：表不存在
      // 会抛错，这正是要的信号。
      // Reachability is "these tables really exist". The connection was opened and
      // initialised at service init, so one lookup confirms the schema is in place: a
      // missing table throws, which is exactly the signal wanted.
      await manager().findOne(ENTITY.member, { where: { id: '__probe__' } as never })
    },
    migrate: async () => await recordInitialMigration(manager(), options.now()),
    migrations: async () => await readMigrations(manager()),
    seed: async input => {
      await seedSite(manager(), input)
    },
    createOwner: async input => await createOwnerRecord(manager(), input, options.now()) as never,
    createWelcomeTopic: async input => await seedWelcomeTopic(manager(), input),
  }
}

/**
 * Record the single initial migration mark.
 *
 * Tables come from the data source's `synchronize`, so there is nothing to run — only a mark to
 * write, because an installer that reports no migrations looks like it forgot to.
 * 记录唯一一次初始迁移标记。表由数据源的 `synchronize` 建出，因此没有要执行的东西——只有一个标记要写，因为一个报告
 * 「没有迁移」的安装器看起来像是忘了做。
 * @param manager - the entity manager.
 * @param now - the instant.
 * @returns the mark list.
 */
async function recordInitialMigration(manager: EntityManager, now: number): Promise<readonly MigrationMark[]> {
  const mark: MigrationMark = { version: '0001-initial', success: true, errorInfo: '', retryCount: 0, at: now }
  await writeMarker(manager, now, mark.version)
  return [mark]
}

/**
 * Write the owner's forum-side profile and grant the owner role.
 *
 * The owner's identity belongs to auth-core; this writes only what the forum adds on top.
 * 写入站长的论坛侧资料并授予站长角色。站长的身份归 auth-core 所有；这里只写论坛在其之上补充的部分。
 * @param manager - the entity manager.
 * @param input - the username, password and avatar the installer collected.
 * @param now - the instant.
 * @returns the member id.
 */
async function createOwnerRecord(
  manager: EntityManager,
  input: { readonly username: string, readonly password: string, readonly avatar: string },
  now: number,
): Promise<string> {
  const memberId = `u_${input.username}`
  await ensureMember(manager, memberId, input.username, now)
  await bindOwner(manager, { memberId })
  return memberId
}

/**
 * Whether the installed marker exists.
 * @param manager - the entity manager.
 * @returns true once installation finished.
 */
async function markerExists(manager: EntityManager): Promise<boolean> {
  try {
    const row = await manager.findOne(INSTALL_MARKER_TABLE, { where: { config_key: INSTALL_MARKER_KEY } as never })
    return row !== null && row !== undefined
  } catch {
    return false
  }
}

/**
 * Write the installed marker (and the migration version beside it).
 * @param manager - the entity manager.
 * @param now - the instant.
 * @param version - the migration version, when the marker is written by a migration.
 */
async function writeMarker(manager: EntityManager, now: number, version?: string): Promise<void> {
  const key = version === undefined ? INSTALL_MARKER_KEY : `migration.${version}`
  const existing = await manager.findOne(INSTALL_MARKER_TABLE, { where: { config_key: key } as never })
  if (existing !== null && existing !== undefined) return
  await manager.insert(INSTALL_MARKER_TABLE, {
    id: `cfg-${key}`, config_key: key, config_value: JSON.stringify(true),
    name: key, description: '', update_time: now,
  })
}

/**
 * Read the migration markers the installer wrote.
 * @param manager - the entity manager.
 * @returns the marks.
 */
async function readMigrations(manager: EntityManager): Promise<readonly MigrationMark[]> {
  const rows = await manager.find(INSTALL_MARKER_TABLE, { where: {} as never })
  return rows
    .map(row => String((row as { config_key?: unknown }).config_key ?? ''))
    .filter(key => key.startsWith('migration.'))
    .map(key => ({ version: key.slice('migration.'.length), success: true, errorInfo: '', retryCount: 0, at: 0 }))
}

/**
 * Count the rows that would be destroyed by initialising over this database.
 * 统计初始化会毁掉的行数。
 * @param manager - the entity manager.
 * @returns the row count across the content tables.
 */
async function contentCount(manager: EntityManager): Promise<number> {
  let total = 0
  for (const table of CONTENT_ENTITIES) {
    try {
      const rows = await manager.find(table, { where: {} as never })
      total += rows.length
    } catch {
      // 表不存在等于没有内容。
      // A missing table means no content.
    }
  }
  return total
}

/**
 * Ensure the forum-side member profile exists for the owner.
 * @param manager - the entity manager.
 * @param memberId - the member id derived from the auth-core user.
 * @param nickname - the display name.
 * @param now - the instant.
 */
async function ensureMember(manager: EntityManager, memberId: string, nickname: string, now: number): Promise<void> {
  const existing = await manager.findOne(ENTITY.member, { where: { id: memberId } as never })
  if (existing !== null && existing !== undefined) return
  await manager.insert(ENTITY.member, {
    id: memberId, username: nickname, email: null, phone: null, email_verified: true,
    nickname, avatar: null, gender: null, birthday: null, background_image: null,
    home_page: null, description: null, score: 0, exp: 0, level: 1, status: 0,
    topic_count: 0, comment_count: 0, follow_count: 0, fans_count: 0,
    forbidden_until: 0, create_time: now, update_time: now,
  })
}

/**
 * Build the one-time token file over a directory the host supplies.
 *
 * The token is a **file** seam rather than a row because the database it protects
 * may not exist yet — that is bootstrap.md's key decision 1 stated as code.
 * 在宿主提供的目录之上构建一次性口令文件。口令是**文件**接缝而不是行，因为它所保护的数据库可能还不存在——这就是
 * bootstrap.md 关键决策 1 的代码表达。
 * @param options - where the file lives and how a token is minted.
 * @returns the token file seam.
 */
export function createTokenFile(options: {
  readonly directory: string
  readonly readFile: (path: string) => string | undefined
  readonly writeFile: (path: string, content: string) => void
  readonly removeFile: (path: string) => void
  readonly mintToken: () => string
}): SetupTokenFile {
  const path = `${options.directory.replaceAll('\\', '/')}/install-token`
  return {
    read: async () => options.readFile(path),
    create: async () => {
      const token = options.mintToken()
      options.writeFile(path, token)
      return token
    },
    remove: async () => options.removeFile(path),
  }
}

/**
 * Read the entity manager, failing loudly when the site database is not open yet.
 *
 * Failing loudly is the point: an installer that silently returned `undefined` would report every
 * step as skipped rather than as broken.
 * 读取实体管理器，数据库尚未打开时大声失败。
 *
 * 大声失败正是要点：一个静默返回 `undefined` 的安装器会把每一步都报成「跳过」而不是「坏了」。
 * @param source - the data source accessor.
 * @returns the manager.
 */
function managerAccessor(source: () => DataSource | undefined): () => EntityManager {
  return (): EntityManager => {
    const opened = source()
    if (opened === undefined) throw new Error('site database is not open yet')
    return opened.manager
  }
}
