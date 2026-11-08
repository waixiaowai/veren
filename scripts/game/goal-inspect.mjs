/** Read the newest goal/run facts so the loop can tell where a run works and why it ended. */
import { DatabaseSync } from 'node:sqlite'

const db = new DatabaseSync('deepseek/.dsh/game-kernel.sqlite', { readOnly: true })
console.log('goals', JSON.stringify(db.prepare('select id, created_by, workspace, status from game_goals order by rowid desc limit 3').all(), null, 1))
console.log('run', JSON.stringify(db.prepare('select id, state, attempt, last_error, evidence_json, snapshot_json, plan_json from game_runs order by rowid desc limit 1').get(), null, 1).slice(0, 1500))
console.log('outbox', JSON.stringify(db.prepare('select reference, status, last_error from game_outbox order by rowid desc limit 3').all(), null, 1))
