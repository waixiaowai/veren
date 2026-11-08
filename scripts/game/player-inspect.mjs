/** Read the newest goal/run, outbox and the player's character facts for the loop. */
import { DatabaseSync } from 'node:sqlite'

const personId = process.argv[2] ?? 'agent_b2913013-2506-4184-92a8-902d522f04a3'
const kernel = new DatabaseSync('deepseek/.dsh/game-kernel.sqlite', { readOnly: true })
const character = new DatabaseSync('deepseek/.dsh/game-character.sqlite', { readOnly: true })

console.log('run', JSON.stringify(kernel.prepare('select id, state, attempt, last_error, evidence_json, snapshot_json from game_runs order by rowid desc limit 1').get()))
console.log('outbox', JSON.stringify(kernel.prepare('select reference, status, attempts, last_error from game_outbox order by rowid desc limit 4').all()))
console.log('goals', JSON.stringify(kernel.prepare('select id, status, workspace from game_goals order by rowid desc limit 3').all()))
console.log('quests', JSON.stringify(character.prepare('select quest_id, status from game_quest_states where person_id = ?').all(personId)))
console.log('wallet', JSON.stringify(character.prepare('select id, available from game_wallet_accounts where id = ?').all(personId)))
console.log('inventory', JSON.stringify(character.prepare('select item_key, amount from game_inventory where person_id = ?').all(personId)))
console.log('character', JSON.stringify(character.prepare('select profession, energy, credit from game_characters where person_id = ?').all(personId)))
console.log('proficiency', JSON.stringify(character.prepare('select profession, value from game_proficiency where person_id = ?').all(personId)))
console.log('skills', JSON.stringify(character.prepare('select skill_id, level from game_skills where person_id = ?').all(personId)))
console.log('equipment', JSON.stringify(character.prepare('select label, slot, durability from game_equipment where person_id = ?').all(personId)))
console.log('settlements', JSON.stringify(character.prepare('select kind, business_id, passed, worker from game_settlement order by rowid desc limit 4').all()))
console.log('cancellations', JSON.stringify(character.prepare("select kind, business_id, reason from game_cancellations order by rowid desc limit 4").all()))
