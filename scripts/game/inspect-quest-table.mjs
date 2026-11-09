/** Show the real quest tables and the buyer's quest rows so the acceptance can reset them correctly. 查看委托表与买家行。 */
import { DatabaseSync } from 'node:sqlite'

const db = new DatabaseSync('deepseek/.dsh/game-character.sqlite', { readOnly: true })
const tables = db.prepare("select name from sqlite_master where type = 'table' and name like '%quest%'").all()
console.log('tables ::', JSON.stringify(tables))
for (const table of tables) {
  const columns = db.prepare(`pragma table_info(${table.name})`).all().map(row => row.name)
  console.log(table.name, ':: columns ::', JSON.stringify(columns))
  const rows = db.prepare(`select * from ${table.name} limit 2`).all()
  console.log(' rows ::', JSON.stringify(rows).slice(0, 300))
}
