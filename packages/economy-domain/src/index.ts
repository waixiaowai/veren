/**
 * @veren/economy-domain — the ecosystem's pure vocabulary and rules.
 *
 * No Cordis, no storage, no clocks: every export is a type, a table or a pure
 * function, so each rule is unit-testable on its own and the service layer can
 * only compose checked decisions.
 *
 * @veren/economy-domain — 生态的纯词汇与规则。
 *
 * 不依赖 Cordis、不依赖存储、不依赖时钟：每个导出都是类型、表或纯函数，因此每条规则
 * 都能单独单测，服务层只能组合已经校验过的决定。
 *
 * @module @veren/economy-domain
 */

export type { Branded, ControllerId, UserId, PersonId, AccountId, QuestId, DeliveryId, SettlementId } from './ids.ts'
export type {
  TransactionId, EntryId, HoldId, ListingId, VersionId, OrderId, LicenseId, CraftId, AllowanceId,
  NegotiationId, UsageId, ReputationId, AssetKind, HoldPurpose, BudgetPeriod, NicheId, CandidateId, TrialId,
  BaselineId, ConnectorId, ExplorationId,
} from './ids.ts'
export {
  ASSET_KINDS, HOLD_PURPOSES, BUDGET_PERIODS, asControllerId, asUserId, asPersonId, asAccountId, asQuestId,
  asDeliveryId, asSettlementId, asTransactionId, asHoldId, asListingId, asVersionId, asOrderId, asLicenseId,
  asCraftId, asAllowanceId, asNegotiationId, asNicheId, asCandidateId, asTrialId, asConnectorId,
} from './ids.ts'
export {
  ECONOMY_ERRORS, EconomyError, codeOf, kindOf, isRetryable, economyError, asEconomyError,
  type EconomyErrorKind, type EconomyErrorCode, type EconomyErrorDetails,
} from './errors.ts'
export {
  BPS_DENOMINATOR, isAmount, assertAmount, assertBalance, assertFeeBps, feeOf, chargeOf, addAmounts,
  type Charge,
} from './amount.ts'
export {
  QUEST_STATUSES, QUEST_EDGES, ORDER_STATUSES, ORDER_EDGES, CRAFT_STATUSES, CRAFT_EDGES, LICENSE_STATUSES,
  LICENSE_EDGES, LICENSE_MODES, canTransition, assertTransition, isQuestFinal, isQuestEditable,
  type QuestStatus, type OrderStatus, type CraftStatus, type LicenseStatus, type LicenseMode,
} from './states.ts'
export {
  ZERO_BALANCES, LEDGER_OPERATIONS, assertBalances, afterHold, afterRelease, afterSettleHold, afterDeposit,
  afterWithdraw, applyOperation, transactionBalanced, totalSupply,
  type Balances, type LedgerOperation, type EntryLeg,
} from './ledger.ts'
export {
  sameController, canEditQuest, canCancelQuest, canDeliver, isConflictedReviewer, licenseUsable, canMountSkill,
  ALLOWANCE_DECISIONS, allowanceDecision,
  type Party, type QuestFacts, type LicenseFacts, type AllowanceFacts, type AllowanceDecision,
} from './access.ts'
export {
  ZERO_USAGE, USAGE_BUCKETS, bucketOf, addUsage, usageTotal, isUsageEmpty, usageFromHost, sumUsage,
  subtractUsage, usageAtLeast, usageEquals, assertTokenBudget,
  type ModelUsage, type UsageBucket, type UsageSample,
} from './usage.ts'
export {
  CANDIDATE_STATUSES, TRIAL_VERDICTS, MIN_COMPARABLE_SAMPLES, CONNECTOR_MODES, EXPLORATION_RISKS,
  nicheKeyOf, comparableEnvironments, judgeTrial, assertTrialBudget, rankReusable, decideExploration,
  type Environment, type CandidateStatus, type TrialVerdict, type TrialDimensions, type TrialOutcome,
  type ReusableCandidate, type ConnectorMode, type ExplorationRisk, type ExplorationDecision,
} from './evolution.ts'
