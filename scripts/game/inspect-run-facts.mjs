/** Inspect one run's plugin facts and the character plugin surface names. 检查一次运行的插件事实与角色端口命名。 */
import { DatabaseSync } from 'node:sqlite'

const runId = process.argv[2] ?? ''
const kernel = new DatabaseSync('deepseek/.dsh/game-kernel.sqlite', { readOnly: true })
const events = kernel.prepare('select kind, payload from game_run_events where run_id = ? order by create_time').all(runId)
for (const event of events) console.log(event.kind, '::', String(event.payload).slice(0, 220))
