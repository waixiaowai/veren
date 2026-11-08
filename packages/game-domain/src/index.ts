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
export {
  BASE_CHECKS, BASELINE_RISKS, MIN_PLAN_TOKENS,
  executionPlan, planSkills, skillIsEffective,
  type ExecutionPlan, type PlanAsset, type PlanInput, type PlanRefusal, type PlanSkill,
} from './plan.ts'
export {
  BASE_BUDGET_BP, SKILL_CHECKS, SKILL_RULES, rulesOf, skillAcceptanceOf, skillCheckOf, skillChecksOf, skillEffects,
  type SkillCheck, type SkillCheckKind, type SkillEffects, type SkillRule,
} from './skills.ts'
export {
  BASE_TOOLS, DSH_TOOL_RANGE, TOOL_PLUGINS, toolPluginOf, toolPluginsOf,
  type ToolPluginBinding,
} from './plugins.ts'
export { fingerprintOf, stableMap } from './hash.ts'
export {
  BASE_TOOLS_BY_PRESET, HOST_BASE_TOOLS, TRIAL_CREDENTIAL_TOOLS, TRIAL_DENIED_TOOLS,
  TRIAL_EXTERNAL_WRITE_TOOLS, TRIAL_PUBLISH_TOOLS,
  baseTools, isBaseTool, trialLimits, validateOffer,
  type CompatibilitySpec, type FeedbackKind, type FeedbackStatus, type LicenseGrant,
  type OfferPolicy, type OfferStatus, type OfferVersionSpec, type PermissionSpec,
  type PluginOffer, type SkillSpec, type TestCaseStatus, type ToolRef, type TrialLimits,
  type UpgradeOption,
} from './plugin-economy.ts'
export { upgradeOptions } from './plugin-upgrade.ts'
export {
  PROFESSION_STEPS, TOKENS_PER_FOCUS, baseSteps, planFor,
  type EffectiveSkill, type ExecutionPlanV2, type LicensedPlugin, type PlanInputV2,
} from './plugin-plan.ts'
