/** Inspect the live character database schema for the journal, wallet and listing tables. */
import { DatabaseSync } from 'node:sqlite'

const db = new DatabaseSync('deepseek/.dsh/game-character.sqlite', { readOnly: true })
for (const table of ['game_write_journal', 'game_wallet_accounts', 'game_listings']) {
  const columns = db.prepare(`pragma table_info(${table})`).all().map(row => String(row.name))
  console.log(table, '::', columns.join(','))
}
const indexes = db.prepare("select name, sql from sqlite_master where type = 'index' and sql is not null").all()
for (const row of indexes) console.log('index', row.name, '::', String(row.sql).slice(0, 200))
