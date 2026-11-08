/**
 * Legacy license migration: old equipment rows are read-only archives now, reached through raw
 * SQL because they no longer have entities. A row can become a plugin license only when an
 * explicit mapping names the (package, version) it stood for; unmapped rows go to a pending list
 * and are never granted automatically. The migration is idempotent — the license id is derived
 * from (person, offer, version) and the unique index backs it — and it never moves money, so
 * repeating it cannot refund or charge anything.
 *
 * 旧授权迁移：旧装备行现在只是只读归档，由于它们已没有实体，改用裸 SQL 访问。只有当显式映射点名它对应的
 * （包名, 版本）时，一行才转成插件授权；无映射的行进入待处理清单，绝不自动发放。迁移幂等——授权 id 由
 * （人、商品、版本）推导且唯一索引兜底——且它从不移动资金，因此重复执行不会退款也不会扣费。
 *
 * @module @veren/game-character/plugin-migration
 */

import { fingerprintOf } from '@veren/game-domain'
import type { DataSource } from '@veren/orm'
import { isBaseHostPackage } from './plugin-rules.ts'
import type { AtomicWriter } from './tx.ts'

/** One explicit mapping from a legacy install reference to a real plugin version. 一条从旧安装引用到真实插件版本的显式映射。 */
export interface LegacyLicenseMapping {
  /** The value stored in the legacy equipment `install_ref`. 旧装备 `install_ref` 里存的值。 */
  readonly installRef: string
  readonly offerName: string
  readonly version: string
}

/** One legacy row that could not be granted. 一条无法发放的旧行。 */
export interface PendingMigration {
  readonly personId: string
  readonly installRef: string
  readonly reason: string
}

/** What one migration run did. 一次迁移做了什么。 */
export interface MigrationReport {
  readonly granted: readonly { readonly personId: string; readonly offerName: string; readonly version: string }[]
  /** Rows that already had the license, so nothing was written. 已有授权、未写任何东西的行。 */
  readonly alreadyGranted: readonly string[]
  readonly pending: readonly PendingMigration[]
}

/** Build the deterministic license id the unique index also protects. 构造唯一索引同样保护的确定授权 id。 */
export function migrationLicenseId(personId: string, offerName: string, version: string): string {
  return `license_${fingerprintOf([personId, offerName, version])}`
}

/** What one dry run would do; nothing is written. 一次试运行会做什么；不写任何东西。 */
export interface MigrationPlan {
  /** Rows a real run would grant. 真实运行会发放的行。 */
  readonly wouldGrant: readonly { readonly personId: string; readonly installRef: string; readonly offerName: string; readonly version: string }[]
  readonly alreadyGranted: readonly string[]
  readonly pending: readonly PendingMigration[]
}

/** One legacy equipment row, read-only through raw SQL. 一条旧装备行，只通过裸 SQL 读取。 */
interface LegacyEquipmentRow {
  readonly personId: string
  readonly installRef: string
}

/**
 * Preview the license migration without writing: the same mapping and pending classification as
 * a real run, so operators can review the exact would-grant list before touching the database.
 * 不写入地预览授权迁移：与真实运行相同的映射与待处理分类，让运维在触碰数据库前审阅精确的待发放清单。
 * @param writer - the atomic writer over the character database (read-only use here).
 * @param mappings - the explicit (installRef -> offer/version) list.
 * @returns the would-grant list, already-present keys and pending rows.
 */
export async function planLegacyLicenseMigration(
  writer: AtomicWriter, mappings: readonly LegacyLicenseMapping[],
): Promise<MigrationPlan> {
  const byRef = mappingIndex(mappings)
  const wouldGrant: { personId: string; installRef: string; offerName: string; version: string }[] = []
  const alreadyGranted: string[] = []
  const pending: PendingMigration[] = []
  for (const row of await legacyEquipmentOf(writer.source)) {
    const mapping = mappingOf(byRef, row, pending)
    if (mapping === undefined) continue
    if (await licenseExists(writer.source, row.personId, mapping)) {
      alreadyGranted.push(`${row.personId}:${mapping.offerName}@${mapping.version}`)
      continue
    }
    wouldGrant.push({ personId: row.personId, installRef: row.installRef, offerName: mapping.offerName, version: mapping.version })
  }
  return { wouldGrant, alreadyGranted, pending }
}

/** The working copy of one report while the migration runs. 迁移运行中的报告工作副本。 */
interface DraftReport {
  readonly granted: { personId: string; offerName: string; version: string }[]
  readonly alreadyGranted: string[]
  readonly pending: PendingMigration[]
}

/**
 * Grant plugin licenses for mapped legacy rows, idempotently and without money movement.
 * 为有映射的旧行发放插件授权，幂等且不移动资金。
 * @param writer - the atomic writer over the character database.
 * @param mappings - the explicit (installRef -> offer/version) list; anything absent stays pending.
 * @param now - the clock, injectable for tests.
 * @returns what was granted, skipped and left pending.
 */
export async function migrateLegacyLicenses(
  writer: AtomicWriter, mappings: readonly LegacyLicenseMapping[], now: () => number = Date.now,
): Promise<MigrationReport> {
  const byRef = mappingIndex(mappings)
  const report: DraftReport = { granted: [], alreadyGranted: [], pending: [] }
  for (const row of await legacyEquipmentOf(writer.source)) await grantOne(writer, byRef, row, report, now)
  return report
}

/** Read every legacy equipment row through raw SQL, in a stable order. 通过裸 SQL 稳定顺序读取全部旧装备行。 */
async function legacyEquipmentOf(source: DataSource): Promise<readonly LegacyEquipmentRow[]> {
  const result = await source.query('SELECT person_id, install_ref FROM game_equipment ORDER BY rowid')
  return result.rows.map(row => ({ personId: String(row['person_id']), installRef: String(row['install_ref'] ?? '') }))
}

/** Index the explicit mappings, ignoring empties and host base packages. 为显式映射建索引，忽略空值与宿主基础包。 */
function mappingIndex(mappings: readonly LegacyLicenseMapping[]): ReadonlyMap<string, LegacyLicenseMapping> {
  const byRef = new Map<string, LegacyLicenseMapping>()
  for (const mapping of mappings) {
    if (mapping.installRef.trim() !== '' && !isBaseHostPackage(mapping.offerName)) byRef.set(mapping.installRef, mapping)
  }
  return byRef
}

/** Classify one legacy row: its mapping, or a pending entry. 归类一条旧行：映射或待处理项。 */
function mappingOf(
  byRef: ReadonlyMap<string, LegacyLicenseMapping>, row: LegacyEquipmentRow, pending: PendingMigration[],
): LegacyLicenseMapping | undefined {
  const mapping = byRef.get(row.installRef)
  if (mapping !== undefined) return mapping
  pending.push({ personId: row.personId, installRef: row.installRef, reason: row.installRef === '' ? 'no-install-ref' : 'no-mapping' })
  return undefined
}

/** Whether the exact license already exists. 精确授权是否已存在。 */
async function licenseExists(source: DataSource, personId: string, mapping: LegacyLicenseMapping): Promise<boolean> {
  const result = await source.query(
    'SELECT 1 AS present FROM game_license WHERE person_id = ? AND offer_name = ? AND version = ?',
    [personId, mapping.offerName, mapping.version],
  )
  return result.rows.length > 0
}

/** Grant or classify one legacy row. 发放或归类一条旧行。 */
async function grantOne(
  writer: AtomicWriter, byRef: ReadonlyMap<string, LegacyLicenseMapping>,
  row: LegacyEquipmentRow, report: DraftReport, now: () => number,
): Promise<void> {
  const mapping = mappingOf(byRef, row, report.pending)
  if (mapping === undefined) return
  const key = `${row.personId}:${mapping.offerName}@${mapping.version}`
  if (await licenseExists(writer.source, row.personId, mapping)) {
    report.alreadyGranted.push(key)
    return
  }
  try {
    await writer.source.query(
      'INSERT INTO game_license (id, person_id, offer_name, version, order_id, scope_json, create_time) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [migrationLicenseId(row.personId, mapping.offerName, mapping.version), row.personId, mapping.offerName,
        mapping.version, '', JSON.stringify({ migratedFrom: row.installRef }), now()],
    )
    report.granted.push({ personId: row.personId, offerName: mapping.offerName, version: mapping.version })
  } catch (error: unknown) {
    if (error instanceof Error && /UNIQUE constraint failed/i.test(error.message)) { report.alreadyGranted.push(key); return }
    throw error
  }
}
