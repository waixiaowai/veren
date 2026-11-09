/** Record the real UNIQUE index DDL of the plugin-economy tables as evidence. 记录插件经济表的真实 UNIQUE 索引 DDL。 */
import { writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

const db = new DatabaseSync('deepseek/.dsh/game-character.sqlite', { readOnly: true })
const names = ['game_license_version_uq', 'game_order_business_uq', 'game_feedback_run_uq', 'game_test_case_feedback_version_uq', 'game_plugin_snapshot_version_uq', 'game_studio_license_combo_uq', 'game_plugin_snapshot_immutable']
const rows = db.prepare("select name, type, sql from sqlite_master where name in (" + names.map(() => '?').join(',') + ") order by name").all(...names)
const record = rows.map(row => ({ name: row.name, type: row.type, unique: /CREATE UNIQUE/i.test(String(row.sql)), sql: row.sql }))
writeFileSync('artifacts/game-browser/plugin-unique-indexes.json', JSON.stringify(record, null, 2))
for (const row of record) console.log(row.type, row.name, 'unique=' + row.unique)
