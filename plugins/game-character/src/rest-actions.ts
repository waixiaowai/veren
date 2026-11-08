/**
 * The rest action, kept out of the removed equipment module: resting restores energy by the
 * public rate and persists the new attributes in one transaction. It has no equipment or
 * material dependency, so it survives the equipment economy unchanged.
 *
 * 休息动作，从已删除的装备模块中拆出：按公开速率恢复精力并在同一事务内保存新属性。它不依赖装备或材料，因此
 * 在装备经济退出后原样保留。
 *
 * @module @veren/game-character/rest-actions
 */

import { restEnergy } from '@veren/game-domain'
import { refuse } from './errors.ts'
import { saveStateWithin, workStateWithin } from './state-actions.ts'
import type { AtomicWriter } from './tx.ts'

/**
 * 休息若干小时，按公开速率恢复精力。Rest for a number of hours, restoring energy by
 * the public rate.
 * @param writer - the atomic writer over the character database.
 * @param personId - the resting character.
 * @param hours - whole hours, 1..24.
 * @returns the character's new state.
 */
export async function restWithin(writer: AtomicWriter, personId: string, hours: number): Promise<import('./state-actions.ts').CharacterView> {
  if (!Number.isSafeInteger(hours) || hours <= 0 || hours > 24) {
    throw refuse('GAME_INVALID_INPUT', 'hours must be an integer between 1 and 24', { hours: String(hours) })
  }
  const result = await writer.run({
    businessKey: '', kind: 'rest', parts: [personId, String(hours)], scope: `person:${personId}`,
  }, async manager => {
    const state = await workStateWithin(manager, personId, writer.identity)
    await saveStateWithin(manager, restEnergy(state, hours))
    return await workStateWithin(manager, personId, writer.identity)
  })
  return result.value
}
