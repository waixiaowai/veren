/** List non-terminal runs and the buyer's plugin runs. 列出未终局运行与买家的插件运行。 */
import { DatabaseSync } from 'node:sqlite'

const kernel = new DatabaseSync('deepseek/.dsh/game-kernel.sqlite', { readOnly: true })
const active = kernel.prepare("select id, state, attempt, coalesce(last_error, '') as last_error, update_time from game_runs where state not in ('completed','failed','stopped') order by rowid desc limit 10").all()
console.log('active runs ::', JSON.stringify(active, null, 0).slice(0, 1500))
const buyer = kernel.prepare("select e.run_id, e.payload, r.state from game_run_events e join game_runs r on r.id = e.run_id where e.kind = 'run.pluginRun' order by e.rowid desc limit 10").all()
for (const row of buyer) {
  const payload = JSON.parse(String(row.payload))
  if (payload.personId !== 'agent_bb014800-c9d5-445c-b6a2-dbcbb91022cc') continue
  console.log(row.run_id, `${payload.offerName}@${payload.version}`, 'state=' + String(row.state))
}
