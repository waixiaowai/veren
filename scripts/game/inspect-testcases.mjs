/** Read the latest test cases and their real verdicts. 读取最近测试案例与真实结论。 */
import { DatabaseSync } from 'node:sqlite'

const db = new DatabaseSync('deepseek/.dsh/game-character.sqlite', { readOnly: true })
const rows = db.prepare('select id, offer_name, version, status, manual, run_id, substr(actual,1,700) as actual from game_test_case order by rowid desc limit 6').all()
for (const row of rows) console.log(JSON.stringify(row))
