/**
 * Crafting: explicit recipes with deterministic inputs and outputs. A failed
 * craft consumes exactly the materials the recipe lists and nothing else; a
 * successful one also spends the energy and returns the output.
 *
 * 制作：输入输出确定的明确配方。制作失败只消耗配方明确列出的材料，不碰其它资产；成功则再消耗精力并返回产出。
 *
 * @module @veren/game-domain/recipes
 */

import { spendEnergy } from './attributes.ts'
import type { CharacterState, Recipe, RecipeOutput } from './types.ts'

/** Why one recipe cannot be crafted now. 现在不能制作某配方的原因。 */
export type CraftRefusal =
  | 'wrong-profession'
  | 'missing-skill'
  | 'not-enough-energy'
  | 'missing-materials'
  | 'invalid-recipe'

/** The result of asking whether one recipe is craftable. 询问某配方能否制作的结果。 */
export interface CraftCheck {
  readonly ok: boolean
  readonly refusal?: CraftRefusal
  /** The material keys the recipe names that the character lacks. 角色缺少的、配方点名的材料。 */
  readonly missing?: readonly string[]
}

/** Check a recipe and the character against it. 检查配方与角色是否匹配。 */
export function canCraft(state: CharacterState, recipe: Recipe): CraftCheck {
  if (recipe.output.amount <= 0 || recipe.inputs.energy < 0) return { ok: false, refusal: 'invalid-recipe' }
  if (recipe.profession !== state.profession) return { ok: false, refusal: 'wrong-profession' }
  const known = new Set(state.skills.map(skill => skill.skillId))
  if (recipe.requiredSkills.some(skill => !known.has(skill))) return { ok: false, refusal: 'missing-skill' }
  if (state.attributes.energy < recipe.inputs.energy) return { ok: false, refusal: 'not-enough-energy' }
  const missing = Object.entries(recipe.inputs.materials)
    .filter(([key, amount]) => (state.inventory[key] ?? 0) < amount)
    .map(([key]) => key)
  if (missing.length > 0) return { ok: false, refusal: 'missing-materials', missing }
  return { ok: true }
}

/** What one craft attempt produced. 一次制作尝试产出什么。 */
export interface CraftOutcome {
  readonly state: CharacterState
  readonly output?: RecipeOutput
  /** The materials consumed, whether or not the craft succeeded. 无论成败都消耗的材料。 */
  readonly consumed: Readonly<Record<string, number>>
  readonly success: boolean
}

/**
 * Consume one recipe and optionally produce its output.
 * @param state - the crafter.
 * @param recipe - the recipe.
 * @param success - whether the craft attempt succeeds.
 * @returns the next state and the output, or the refusal.
 */
export function craft(state: CharacterState, recipe: Recipe, success: boolean): CraftOutcome | { readonly refusal: CraftRefusal } {
  const check = canCraft(state, recipe)
  if (!check.ok) return { refusal: check.refusal ?? 'invalid-recipe' }
  const inventory = { ...state.inventory }
  for (const [key, amount] of Object.entries(recipe.inputs.materials)) {
    inventory[key] = (inventory[key] ?? 0) - amount
  }
  const spent = spendEnergy({ ...state, inventory }, recipe.inputs.energy)
  if (!success) return { state: spent, consumed: recipe.inputs.materials, success: false }
  return {
    state: { ...spent, inventory: { ...inventory, [recipe.output.key]: (inventory[recipe.output.key] ?? 0) + recipe.output.amount } },
    output: recipe.output, consumed: recipe.inputs.materials, success: true,
  }
}
