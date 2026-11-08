/** Inspect the live kernel database run and goal state. */
import { DatabaseSync } from 'node:sqlite'

const db = new DatabaseSync('deepseek/.dsh/game-kernel.sqlite', { readOnly: true })
const tables = db.prepare("select name from sqlite_master where type = 'table'").all().map(row => String(row.name))
console.log('tables:', tables.join(','))
for (const table of ['game_runs', 'game_goals', 'game_outbox', 'game_settlements']) {
  try {
    const rows = db.prepare(`select * from ${table} order by rowid desc limit 3`).all()
    console.log(table, JSON.stringify(rows).slice(0, 700))
  } catch (error) {
    console.log(table, 'missing', String(error).slice(0, 60))
  }
}
