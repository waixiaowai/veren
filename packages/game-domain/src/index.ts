/**
 * @veren/game-domain — the playable game's pure rules.
 *
 * Deterministic functions only: attribute bounds and rest, proficiency with
 * diminishing returns, skill gates, credit facts, equipment slots and
 * durability, recipe inputs/outputs, and work eligibility and outcomes. The
 * host-facing pieces (persistence, scheduling, real agents) live in
 * `@veren/game-kernel` and `@veren/game-runner`.
 *
 * @veren/game-domain — 可玩游戏的纯规则。
 *
 * 只含确定性函数：属性上下界与休息、收益递减的熟练度、技能前置、信用事实、装备槽位与耐久、配方输入输出、
 * 工作资格与结果。面向宿主的部分（持久化、调度、真实 Agent）在 `@veren/game-kernel` 与
 * `@veren/game-runner`。
 *
 * @module @veren/game-domain
 */

export type {
  Attributes, Branded, CharacterState, Equipment, EquipmentSlot, LearnedSkill, PersonId,
  ProfessionId, Recipe, RecipeInputs, RecipeOutput, WorkOffer,
} from './types.ts'
export {
  ATTRIBUTE_BOUNDS, adjustCredit, adjustMood, clampAttribute, clampAttributes, restEnergy, spendEnergy,
  type AttributeName,
} from './attributes.ts'
export {
  PROFICIENCY_MAX, canLearn, learnSkill, proficiencyGain, proficiencyOf, raiseProficiency,
  type LearnCheck, type LearnRefusal, type SkillGate,
} from './proficiency.ts'
export {
  CREDIT_DELTA, creditTier, meetsCreditFloor, recordCredit,
  type CreditEvent, type CreditTier,
} from './credit.ts'
export {
  EQUIPMENT_SLOTS, ITEM_EFFICIENCY_BPS, USE_FLOOR, canEquip, canUse, efficiencyBps, equip, maintain, unequip,
  type EquipRefusal, type EquipResult,
} from './equipment.ts'
export {
  canCraft, craft,
  type CraftCheck, type CraftOutcome, type CraftRefusal,
} from './recipes.ts'
export {
  canPay, canTakeWork, resolveWork,
  type WorkCheck, type WorkOutcome, type WorkRefusal,
} from './work.ts'
