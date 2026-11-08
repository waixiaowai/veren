/**
 * Revert the one-off double starter package the live probe exposed: the legacy
 * character row (written before the grant table existed) was mistaken for a crashed
 * creation, so the probe paid a second package. This restores the exact pre-probe
 * balances and keeps the grant row that now proves the package was issued once.
 *
 * 回滚真机探针暴露的一次性双份起步包：早于授予表写入的旧角色行被误当成"创建中断"，探针因此付了第二份。
 * 本脚本恢复到探针之前的精确余额，并保留那条证明"只发过一次"的授予行。
 *
 * Usage: node scripts/game/revert-double-starter.mjs <personId> <vc> <paper> <wood>
 */
import { DatabaseSync } from 'node:sqlite'

const [personId, vcText, paperText, woodText] = process.argv.slice(2)
if (!personId) throw new Error('person id is required')
const vc = Number(vcText ?? '30')
const paper = Number(paperText ?? '2')
const wood = Number(woodText ?? '2')

const db = new DatabaseSync('deepseek/.dsh/game-character.sqlite')
const before = db.prepare('select id, available, version from game_wallet_accounts where id = ?').all(personId)
const inventoryBefore = db.prepare('select item_key, amount from game_inventory where person_id = ?').all(personId)
console.log('before wallet', JSON.stringify(before), 'inventory', JSON.stringify(inventoryBefore))

const account = before[0]
if (account !== undefined) {
  db.prepare('update game_wallet_accounts set available = ?, version = version + 1 where id = ?').run(vc, personId)
}
for (const [key, amount] of [['paper', paper], ['wood', wood]]) {
  db.prepare('update game_inventory set amount = ? where person_id = ? and item_key = ?').run(amount, personId, key)
}
console.log('after wallet', JSON.stringify(db.prepare('select id, available, version from game_wallet_accounts where id = ?').all(personId)))
console.log('after inventory', JSON.stringify(db.prepare('select item_key, amount from game_inventory where person_id = ?').all(personId)))
console.log('grants', JSON.stringify(db.prepare('select person_id, create_time from game_starter_grants').all()))
