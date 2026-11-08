/** Print the append-only facts of one run: how its tool scope was granted. */
import { DatabaseSync } from 'node:sqlite'

const runId = process.argv[2] ?? ''
const db = new DatabaseSync('deepseek/.dsh/game-kernel.sqlite', { readOnly: true })
const rows = db.prepare('select kind, payload from game_run_events where run_id = ? order by rowid').all(runId)
for (const row of rows) {
  console.log(row.kind, '::', String(row.payload).slice(0, 1500), '\n')
}
