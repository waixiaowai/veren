/** Read back the follow-up state from the real databases: schema, snapshots, feedback, tests, runs. 读取收尾状态。 */
import { DatabaseSync } from 'node:sqlite'

const character = new DatabaseSync('deepseek/.dsh/game-character.sqlite', { readOnly: true })
const kernel = new DatabaseSync('deepseek/.dsh/game-kernel.sqlite', { readOnly: true })

const schema = character.prepare("select name, type from sqlite_master where name like 'game_plugin_snapshot%' or name like 'game_test_case_feedback%' or name like 'game_studio_license%'").all()
console.log('schema ::', JSON.stringify(schema))
const snapshots = character.prepare('select offer_name, version, substr(content_hash,1,12) as hash, captured_by, root_dir from game_plugin_snapshot order by version').all()
console.log('snapshots ::', JSON.stringify(snapshots, null, 0).slice(0, 900))
const offers = character.prepare('select name, status, current_version from game_plugin_offer').all()
console.log('offers ::', JSON.stringify(offers))
const licenses = character.prepare('select person_id, offer_name, version from game_license order by version').all()
console.log('licenses ::', JSON.stringify(licenses))
const feedback = character.prepare('select id, status, visibility, version, fixed_version from game_feedback order by rowid desc limit 4').all()
console.log('feedback ::', JSON.stringify(feedback))
const cases = character.prepare('select id, version, status, manual, feedback_id, run_id from game_test_case order by rowid desc limit 4').all()
console.log('cases ::', JSON.stringify(cases))
const runs = kernel.prepare('select id, state, attempt, last_error from game_runs order by rowid desc limit 4').all()
console.log('runs ::', JSON.stringify(runs))
const facts = kernel.prepare("select run_id, kind, substr(payload,1,180) as payload from game_run_events where kind in ('run.pluginSnapshot','run.pluginFacts') order by rowid desc limit 4").all()
console.log('facts ::', JSON.stringify(facts))
