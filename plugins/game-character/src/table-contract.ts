/**
 * The physical table and column names the raw SQL in this plugin depends on. The ORM
 * entities own the logical model; a raw statement cannot go through the query builder,
 * so the names it needs live here once. A consistency test compares this contract with
 * the entity metadata, so renaming an entity breaks the test instead of production.
 *
 * 本插件裸 SQL 依赖的物理表名与列名。ORM 实体拥有逻辑模型；裸语句走不了查询构建器，因此它需要的
 * 名字在这里集中一次。一致性测试会把本契约与实体 metadata 对照，因此实体改名会让测试红，而不是让生产坏。
 *
 * The inventory stock statements and their contract were retired with the equipment economy in
 * Phase C2; the journal and wallet columns below are the raw SQL that still runs.
 * 库存语句与其契约已随 Phase C2 的装备经济退役；下面的日志与钱包列是仍在运行的裸 SQL。
 *
 * @module @veren/game-character/table-contract
 */

/** The write-journal table the legacy repair and the unique index touch. 旧库修复与唯一索引使用的写入日志表。 */
export const JOURNAL_TABLE = 'game_write_journal'

/** The write-journal columns the composite unique index covers. 复合唯一索引覆盖的写入日志列。 */
export const JOURNAL_COLUMNS = {
  /** The authenticated subject owning the key. 拥有该键的认证主体。 */
  scope: 'scope',
  /** The caller's idempotency key. 调用方幂等键。 */
  businessKey: 'business_key',
} as const

/** The current composite unique index of the write journal. 当前写入日志的复合唯一索引。 */
export const JOURNAL_SCOPE_INDEX = 'game_write_journal_scope_key_uq'

/** The legacy unique index on the unscoped journal key, dropped by the repair. 旧版未分域日志键上的唯一索引，由修复删除。 */
export const JOURNAL_LEGACY_INDEX = 'game_write_journal_key_uq'

/** The wallet-account table the legacy repair adds the version column to. 旧库修复补版本列的钱包账户表。 */
export const WALLET_ACCOUNTS_TABLE = 'game_wallet_accounts'

/** The append-only snapshot table the startup migration creates when it is missing. 启动迁移在缺失时创建的只追加快照表。 */
export const SNAPSHOT_TABLE = 'game_plugin_snapshot'

/** The studio licence table the startup migration creates when a database predates sharing. 数据库早于共享功能时启动迁移补建的工作室授权表。 */
export const STUDIO_LICENSE_TABLE = 'game_studio_license'
