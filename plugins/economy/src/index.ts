/**
 * @veren/economy — the agent economy plugin.
 *
 * One Cordis service over the host's `ctx.verenOrm` data source. Business rules
 * live in `@veren/economy-domain`, table shapes in `@veren/economy-store`, and
 * this package owns the orchestration: posting, escrow, settlement, market,
 * rights, production, budgets and negotiation.
 *
 * @veren/economy — 智能体经济插件。
 *
 * 一个建在宿主 `ctx.verenOrm` 数据源上的 Cordis 服务。业务规则住在
 * `@veren/economy-domain`，表形状在 `@veren/economy-store`，本包拥有编排：记账、托管、结算、
 * 市场、权利、生产、预算与协商。
 *
 * @module @veren/economy
 */

import type { EconomyService as EconomyServiceFace } from './service.ts'
import { EconomyService } from './service.ts'

export { Config, DEFAULT_ECONOMY_CONFIG, normalizeConfig } from './config.ts'
export type { EconomyConfig } from './config.ts'
export { EconomyService, ECONOMY_NAME, RECYCLE_OWNER } from './service.ts'
export { EconomyRuntime, repositoriesOf, requireAccount, type EconomyRepos } from './runtime.ts'
export { accountOf, balancesOf, ensureAccountIn, issue, post, postIn, supplyOf, type PostInput } from './ledger.ts'
export { hold, holdIn, pay, payIn, releaseHoldIn, settleHoldIn, type Credit, type HoldInput } from './holds.ts'
export { publishQuest, claimQuest, submitDelivery, cancelQuest, recoverQuests, requireQuest, type QuestInput } from './quests.ts'
export { settleQuest, readSettlement, type SettlementInput, type SettlementView, type Verdict } from './settlement.ts'
export { quoteListing, purchase, recoverOrder, refundOrder, QUOTE_TTL_MS, type Quote } from './market.ts'
export { grantLicenseIn, licensesOf, activeLicenseOf, consumeLicense, revokeLicense, type GrantInput } from './rights.ts'
export { createCraft, fundCraft, advanceCraft, reviewCraft, delistListing, type CraftInput, type CraftKind } from './craft.ts'
export { searchListings, priceReferenceOf, type ListingQuery, type PriceReference } from './catalog.ts'
export { assemble, type MountPlan, type MountResult, type MountRejection } from './mount.ts'
export {
  parametersOf, setParameters, guardTokenBudget, healthOf, type EconomyHealth,
} from './policy.ts'
export {
  setAllowance, fundPerson, allowanceOf, guardSpend, decideApproval, recordUsage, usageOf, budgetOf,
  type AllowanceInput, type BudgetView,
} from './patron.ts'
export { propose, decideProposal, applyProposal, type ProposalInput, type ReferenceKind } from './social.ts'
export {
  bindSession, recordSessionUsage, sessionBindingOf,
  type BindSessionInput, type SessionUsageInput,
} from './session-usage.ts'
export { attributeSessionUsage, mountSessionUsageBridge, tokenUsageOf } from './session-bridge.ts'
export {
  ActorDirectory, ACTOR_HEADER, CONTROLLER_HEADER, headerActorResolver, partyOf,
  type ActorResolver, type Caller,
} from './http-actors.ts'
export { EconomyHttp, mountEconomyHttp, ECONOMY_HTTP_PREFIX } from './http.ts'
export { economyRoutes } from './http-routes.ts'
export { findRoute, matchPattern, type ApiRequest, type ApiResponse, type RouteSpec } from './http-router.ts'
export {
  registerNiche, proposeCandidate, reuseFor, runTrial, promoteBaseline, retireCandidate, currentBaseline,
  acceptanceVerdict, type CandidateInput, type TrialInput,
} from './evolution.ts'
export {
  registerConnector, requestExploration, decideExplorationRequest, completeExploration, revokeConnector,
  type ConnectorInput, type ExplorationInput,
} from './connector.ts'
export type { Actor, Bucket, Leg, OwnerRef, Receipt, AccountSnapshot } from './types.ts'
export type { CraftApi } from './api-craft.ts'
export type { ConnectorApi, EvolutionApi } from './api-evolution.ts'
export type { LedgerApi } from './api-ledger.ts'
export type { MarketApi, MountApi, RightsApi } from './api-market.ts'
export type { PatronApi, PolicyApi, SocialApi } from './api-governance.ts'
export type { QuestsApi } from './api-quests.ts'
export { ECONOMY_ENTITIES, ECONOMY_TABLES } from '@veren/economy-store'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** The economy service. 经济服务。 */
    economy: EconomyServiceFace
  }
}

/** The Loader entry: the service class is the plugin. Loader 入口：服务类即插件。 */
export default EconomyService
