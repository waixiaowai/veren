/** Reset one poisoned quest state row so a live end-to-end run can be dispatched. */
import { DatabaseSync } from 'node:sqlite'

const person = process.argv[2] ?? ''
const quest = process.argv[3] ?? 'quest-auto-summary'
if (person === '') throw new Error('person is required')
const db = new DatabaseSync('deepseek/.dsh/game-character.sqlite')
const before = db.prepare('select person_id, quest_id, status from game_quest_states where person_id = ? and quest_id = ?').all(person, quest)
console.log('before', JSON.stringify(before))
db.prepare("update game_quest_states set status = 'open', update_time = ? where person_id = ? and quest_id = ?").run(Date.now(), person, quest)
console.log('after', JSON.stringify(db.prepare('select person_id, quest_id, status from game_quest_states where person_id = ? and quest_id = ?').all(person, quest)))
