/** Report the live game state: runs, settlements, quest states and wallets. */
import { DatabaseSync } from 'node:sqlite'

const kernel = new DatabaseSync('deepseek/.dsh/game-kernel.sqlite', { readOnly: true })
const runs = kernel.prepare('select id, state, attempt, session_id, last_error from game_runs order by create_time desc limit 5').all()
console.log('runs', JSON.stringify(runs))
const outbox = kernel.prepare('select reference, status, attempts, last_error from game_outbox order by create_time desc limit 5').all()
console.log('outbox', JSON.stringify(outbox))

const character = new DatabaseSync('deepseek/.dsh/game-character.sqlite', { readOnly: true })
console.log('settlements', JSON.stringify(character.prepare('select kind, business_id, passed, worker, rule_version from game_settlement').all()))
console.log('quest states', JSON.stringify(character.prepare('select person_id, quest_id, status from game_quest_states').all()))
console.log('wallets', JSON.stringify(character.prepare('select id, available from game_wallet_accounts').all()))
