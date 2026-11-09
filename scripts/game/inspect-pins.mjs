/** Show the pluginSeat pin written on the goal metadata and the version each run assembled. 显示目标元数据里的 pin 与运行装配版本。 */
import { DatabaseSync } from 'node:sqlite'

const kernel = new DatabaseSync('deepseek/.dsh/game-kernel.sqlite', { readOnly: true })
const goals = kernel.prepare('select id, title, metadata_json from game_goals order by rowid desc limit 8').all()
for (const goal of goals) {
  let metadata = {}
  try { metadata = JSON.parse(String(goal.metadata_json ?? '{}')) } catch { metadata = {} }
  const pin = typeof metadata.pluginSeat === 'string' ? JSON.parse(metadata.pluginSeat) : metadata.pluginSeat
  const runs = kernel.prepare('select id, state from game_runs where goal_id = ?').all(goal.id)
  const versions = runs.map(run => {
    const fact = kernel.prepare("select payload from game_run_events where run_id = ? and kind = 'run.pluginSnapshot'").get(run.id)
    return fact === undefined ? run.state : `${run.state}:${JSON.parse(String(fact.payload)).version}`
  })
  console.log(goal.id, goal.title, 'pin=' + (pin === undefined ? 'none' : `${pin.version}/${pin.runKey}`), 'runs=' + JSON.stringify(versions))
}
