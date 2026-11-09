/** Show goals whose metadata is not empty, and the recent trial goals with their metadata. 查看非空元数据与最近试用目标。 */
import { DatabaseSync } from 'node:sqlite'

const kernel = new DatabaseSync('deepseek/.dsh/game-kernel.sqlite', { readOnly: true })
const nonEmpty = kernel.prepare("select id, title, substr(metadata_json, 1, 260) as metadata from game_goals where metadata_json != '{}' order by rowid desc limit 6").all()
console.log('non-empty metadata ::', JSON.stringify(nonEmpty, null, 0))
const recent = kernel.prepare('select id, title, metadata_json from game_goals order by rowid desc limit 4').all()
for (const goal of recent) console.log('recent ::', goal.id, goal.title, String(goal.metadata_json).slice(0, 400))
