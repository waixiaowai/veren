/**
 * Reset one person's game character so the browser loop can create it from the UI.
 * Deletes only that person's character-side rows; the host identity and every other
 * character stay untouched. Run with the host stopped.
 *
 * 重置某个人的游戏角色，让浏览器闭环能从 UI 里创建它。只删该角色的角色侧行；宿主身份和其他角色不动。宿主停机时运行。
 *
 * Usage: node scripts/game/reset-character.mjs <personId>
 */
import { DatabaseSync } from 'node:sqlite'

const personId = process.argv[2] ?? ''
if (personId === '') throw new Error('person id is required')
const db = new DatabaseSync('deepseek/.dsh/game-character.sqlite')

const tables = [
  ['game_characters', 'person_id'],
  ['game_proficiency', 'person_id'],
  ['game_skills', 'person_id'],
  ['game_equipment', 'person_id'],
  ['game_inventory', 'person_id'],
  ['game_starter_grants', 'person_id'],
  ['game_credit_events', 'person_id'],
  ['game_quest_states', 'person_id'],
  ['game_craft_cooldowns', 'person_id'],
]
for (const [table, column] of tables) {
  try {
    const info = db.prepare(`delete from ${table} where ${column} = ?`).run(personId)
    console.log(table, 'deleted', String(info.changes))
  } catch (error) {
    console.log(table, 'skipped:', String(error).slice(0, 80))
  }
}
for (const table of ['game_wallet_accounts']) {
  try {
    const info = db.prepare(`delete from ${table} where id = ?`).run(personId)
    console.log(table, 'deleted', String(info.changes))
  } catch (error) {
    console.log(table, 'skipped:', String(error).slice(0, 80))
  }
}
console.log('remaining characters', JSON.stringify(db.prepare('select person_id from game_characters').all()))
console.log('grants', JSON.stringify(db.prepare('select person_id from game_starter_grants').all()))
