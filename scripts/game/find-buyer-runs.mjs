/** List the buyer's plugin runs with the version recorded in run.pluginRun, newest first. 列出买家的插件运行及记录版本。 */
import { DatabaseSync } from 'node:sqlite'

const personId = process.argv[2] ?? 'agent_bb014800-c9d5-445c-b6a2-dbcbb91022cc'
const kernel = new DatabaseSync('deepseek/.dsh/game-kernel.sqlite', { readOnly: true })
const rows = kernel.prepare("select e.run_id, e.payload from game_run_events e where e.kind = 'run.pluginRun' order by e.rowid desc limit 40").all()
for (const row of rows) {
  const payload = JSON.parse(String(row.payload))
  if (payload.personId !== personId) continue
  const run = kernel.prepare('select state, last_error from game_runs where id = ?').get(row.run_id)
  console.log(row.run_id, payload.kind, `${payload.offerName}@${payload.version}`, 'trial=' + String(payload.runKey), 'state=' + String(run?.state), 'err=' + String(run?.last_error ?? '').slice(0, 60))
}
