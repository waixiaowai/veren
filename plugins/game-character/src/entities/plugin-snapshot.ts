/**
 * The plugin-snapshot table: one immutable content identity per published offer version.
 * The row is append-only — a repeated capture of the same bytes returns it, a capture of
 * different bytes is refused — so a licensed run can always rebuild the exact package the
 * author published instead of whatever the host later installed.
 *
 * 插件快照表：每个已发布商品版本一行不可变的内容身份。该行只追加——重复抓取同一份字节返回同一行，抓到不同字节
 * 则被拒绝——因此已授权运行永远能重建作者发布的那份包，而不是宿主后来装上的东西。
 *
 * @module @veren/game-character/entities/plugin-snapshot
 */

import { EntitySchema } from '@veren/orm'

/** One captured package version. 一个已抓取的包版本。 */
export interface PluginSnapshotEntity {
  readonly offer_name: string
  readonly version: string
  /** The order-independent content hash over every recorded file. 对全部记录文件求得的、与顺序无关的内容哈希。 */
  readonly content_hash: string
  /** The absolute host path of the entry module inside the snapshot copy. 快照副本内入口模块的宿主绝对路径。 */
  readonly entry_locator: string
  /** The absolute root directory of the snapshot copy. 快照副本的绝对根目录。 */
  readonly root_dir: string
  /** The file facts as JSON: `{path, sha256, bytes}[]`. 文件事实 JSON：`{path, sha256, bytes}[]`。 */
  readonly files_json: string
  /** The package's dependencies and peerDependencies as JSON. 包的 dependencies 与 peerDependencies JSON。 */
  readonly deps_json: string
  /** Who triggered this capture: a person id, an author id, or `system`. 谁触发本次抓取：人物 id、作者 id 或 `system`。 */
  readonly captured_by: string
  readonly create_time: number
}

/**
 * The `game_plugin_snapshot` table, keyed by (offer, version). The composite primary key
 * is the uniqueness contract; no code path updates a row, and the startup migration adds a
 * trigger that refuses an UPDATE outright.
 * `game_plugin_snapshot` 表，以（商品，版本）为键。复合主键即唯一契约；没有任何代码路径更新行，
 * 启动迁移还加了一条直接拒绝 UPDATE 的触发器。
 */
export const PluginSnapshotSchema = new EntitySchema<PluginSnapshotEntity>({
  name: 'GamePluginSnapshot',
  tableName: 'game_plugin_snapshot',
  columns: {
    offer_name: { type: 'varchar', length: 200, primary: true },
    version: { type: 'varchar', length: 64, primary: true },
    content_hash: { type: 'varchar', length: 64 },
    entry_locator: { type: 'text', default: '' },
    root_dir: { type: 'text', default: '' },
    files_json: { type: 'text', default: '[]' },
    deps_json: { type: 'text', default: '{}' },
    captured_by: { type: 'varchar', length: 64, default: 'system' },
    create_time: { type: 'bigint', default: 0 },
  },
  indices: [],
})
