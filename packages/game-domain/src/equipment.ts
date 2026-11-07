/**
 * Equipment: real installed plugins/config counted by slot, with durability.
 * Low maintenance only lowers efficiency or blocks new use; it never deletes
 * work the character already owns.
 *
 * 装备：按槽位计数的真实已安装插件/配置，带耐久。维护不足只会降低效率或阻止新使用，绝不删除角色已有作品。
 *
 * @module @veren/game-domain/equipment
 */

import type { CharacterState, Equipment, EquipmentSlot } from './types.ts'

/** The four slots; one item each. 四个槽位；每槽一件。 */
export const EQUIPMENT_SLOTS: readonly EquipmentSlot[] = ['tool', 'method', 'facility', 'connection']

/** Below this durability an item can still exist but cannot be used for new work. 耐久低于此值时装备仍存在，但不能用于新工作。 */
export const USE_FLOOR = 30

/** The efficiency one item contributes at full durability, in basis points. 满耐久时一件装备贡献的效率（基点）。 */
export const ITEM_EFFICIENCY_BPS = 1_000

/** Why an equip attempt was refused. 装备被拒的原因。 */
export type EquipRefusal = 'slot-occupied' | 'not-installed' | 'broken'

/** The result of one equip attempt. 一次装备尝试的结果。 */
export interface EquipResult {
  readonly state: CharacterState
  readonly equipped?: Equipment
  readonly refusal?: EquipRefusal
}

/** Check whether an item may be equipped now. 检查某装备现在能否装上。 */
export function canEquip(state: CharacterState, item: Equipment): EquipRefusal | undefined {
  if (item.installRef.trim() === '') return 'not-installed'
  if (item.durability <= 0) return 'broken'
  if (state.equipment.some(equipped => equipped.slot === item.slot)) return 'slot-occupied'
  return undefined
}

/** Equip one item into its free slot. 把一件装备装进它空着的槽位。 */
export function equip(state: CharacterState, item: Equipment): EquipResult {
  const refusal = canEquip(state, item)
  if (refusal !== undefined) return { state, refusal }
  return { state: { ...state, equipment: [...state.equipment, item] }, equipped: item }
}

/** Remove one equipped item by id; it stays owned. 按 id 卸下一件装备；它仍归角色所有。 */
export function unequip(state: CharacterState, itemId: string): CharacterState {
  return { ...state, equipment: state.equipment.filter(item => item.id !== itemId) }
}

/** Maintain one equipped item, restoring durability up to 100. 维护一件装备，耐久恢复到最多 100。 */
export function maintain(state: CharacterState, itemId: string, amount = 25): CharacterState {
  return {
    ...state,
    equipment: state.equipment.map(item => item.id === itemId
      ? { ...item, durability: Math.min(100, item.durability + Math.round(amount)) }
      : item),
  }
}

/** Whether one equipped item may be used for new work. 一件装备能否用于新工作。 */
export function canUse(item: Equipment): boolean {
  return item.durability >= USE_FLOOR
}

/** The total efficiency bonus of usable equipment, in basis points (capped at 2x). 可用装备的总效率加成（基点，封顶 2 倍）。 */
export function efficiencyBps(state: CharacterState): number {
  const total = state.equipment.reduce((sum, item) => {
    if (!canUse(item)) return sum
    return sum + Math.round(ITEM_EFFICIENCY_BPS * item.durability / 100)
  }, 0)
  return Math.min(2 * ITEM_EFFICIENCY_BPS, total)
}
