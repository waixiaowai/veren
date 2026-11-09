/** Reset one person's quest state to open so a fresh licensed work run can start. 重置某人的委托状态以便重新跑验收运行。 */
import { DatabaseSync } from 'node:sqlite'

const personId = process.argv[2] ?? 'agent_bb014800-c9d5-445c-b6a2-dbcbb91022cc'
const questId = process.argv[3] ?? 'quest-artisan-order'
const database = new DatabaseSync('deepseek/.dsh/game-character.sqlite')
const updated = database.prepare("update game_quest_states set status = 'open', update_time = ? where person_id = ? and quest_id = ?").run(Date.now(), personId, questId)
console.log('reset quest rows ::', updated.changes)
