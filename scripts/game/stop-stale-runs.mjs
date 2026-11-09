/** Stop the two stale dispatched runs through the durable goal stop API (operator plane). 通过 operator 面停止两个滞留运行。 */
import { DatabaseSync } from 'node:sqlite'

const kernel = new DatabaseSync('deepseek/.dsh/game-kernel.sqlite', { readOnly: true })
const stale = kernel.prepare("select id, goal_id from game_runs where state not in ('completed','failed','stopped')").all()
for (const run of stale) {
  const response = await fetch(`http://127.0.0.1:3080/game/api/goals/${encodeURIComponent(run.goal_id)}/stop`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-game-token': 'local-operator-2026' },
    body: JSON.stringify({ reason: 'acceptance cleanup of a stale dispatched run' }),
  })
  console.log('stop', run.id, response.status, (await response.text()).slice(0, 160))
}
