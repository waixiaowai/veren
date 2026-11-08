/**
 * @veren/game-domain — the playable game's pure rules.
 *
 * Deterministic functions only: attribute bounds and rest, proficiency with
 * diminishing returns, credit facts, work eligibility and outcomes, and the
 * plugin-author economy — offers, trials, upgrades and the licence-driven
 * execution plan. The host-facing pieces (persistence, scheduling, real agents)
 * live in `@veren/game-kernel` and `@veren/game-runner`.
 *
 * @veren/game-domain — 可玩游戏的纯规则。
 *
 * 只含确定性函数：属性上下界与休息、收益递减的熟练度、信用事实、工作资格与结果，以及插件作者经济——
 * 商品、试用、升级与授权驱动的执行计划。面向宿主的部分（持久化、调度、真实 Agent）在 `@veren/game-kernel`
 * 与 `@veren/game-runner`。
 *
 * @module @veren/game-domain
 */

export type {
  Attributes, Branded, CharacterState, LearnedSkill, PersonId, ProfessionId, WorkOffer,
} from './types.ts'
export {
  ATTRIBUTE_BOUNDS, adjustCredit, adjustMood, clampAttribute, clampAttributes, restEnergy, spendEnergy,
  type AttributeName,
} from './attributes.ts'
export {
  PROFICIENCY_MAX, proficiencyGain, proficiencyOf, raiseProficiency,
} from './proficiency.ts'
export {
  CREDIT_DELTA, creditTier, meetsCreditFloor, recordCredit,
  type CreditEvent, type CreditTier,
} from './credit.ts'
export {
  canTakeWork, resolveWork,
  type WorkCheck, type WorkOutcome, type WorkRefusal,
} from './work.ts'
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
  contentHashOf, snapshotMatches,
  type PackageFileFact, type PackageSnapshot,
} from './plugin-snapshot.ts'
export {
  ASSERTION_PARSE_ERROR, assertionsAreMachineCheckable, evaluateExpect, parseAssertions,
  type AssertionExpect, type TestCaseAssertion,
} from './plugin-testcase.ts'
export {
  effectiveStudioGrants,
  type EffectiveStudioLicense, type SharedLicenseOrigin, type StudioLicenseGrant, type StudioMembership,
} from './plugin-studio.ts'
export {
  PROFESSION_STEPS, TOKENS_PER_FOCUS, baseSteps, planFor,
  type EffectiveSkill, type ExecutionPlanV2, type LicensedPlugin, type PlanInputV2,
} from './plugin-plan.ts'
