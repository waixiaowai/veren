/**
 * @veren/game-character — durable characters for the playable game.
 *
 * One Cordis service over the character tables, applying `@veren/game-domain` rules
 * through atomic actions and a settlement book. It never schedules work or calls a
 * model; that is the kernel's and runner's job.
 *
 * @veren/game-character — 可玩游戏的持久角色。
 *
 * 一个 Cordis 服务，通过原子动作与结算簿把 `@veren/game-domain` 规则应用到角色表上。它不调度工作、不调用模型；
 * 那是内核与运行器的职责。
 *
 * @module @veren/game-character
 */

import { GameCharacterService } from './service.ts'

export { GameCharacterService, Config, name as GAME_CHARACTER_NAME } from './service.ts'
export type { Config as CharacterConfig } from './service.ts'
export { CHARACTER_HTTP_PREFIX, mountCharacterHttp } from './http.ts'
export { SERVER_CATALOG, baseTools, questOf } from './catalog.ts'
export type { CatalogView, ServerCatalog } from './catalog.ts'
export { GameError, refuse, requireCount, requireText } from './errors.ts'
export type { GameErrorCode } from './errors.ts'
export { assertActor, assertSamePerson, assertSelf, headerValue, requireSessionId, resolvePrincipal } from './principal.ts'
export type { AuthRequest, AuthSettings, BoundPerson, Principal, PrincipalSource, SessionPersons } from './principal.ts'
export { AtomicWriter, fingerprintOfRequest } from './tx.ts'
export type { AtomicKey, AtomicResult } from './tx.ts'
export { WriteJournal } from './journal.ts'
export type { JournalRow, JournalStatus } from './journal.ts'
export { IdentityBook } from './identity.ts'
export type { IdentityFacts } from './identity.ts'
export { ProfessionRoster } from './roster.ts'
export type { PresetRoster, ProfessionRow } from './roster.ts'
export { CharacterReads } from './read-actions.ts'
export type { CharacterPlanView, PlanSkill, QuestView } from './read-actions.ts'
export {
  TREASURY_SEED, grantStarterPackage, saveStateWithin, stateFingerprint, stateWithin, workStateWithin,
} from './state-actions.ts'
export type { CharacterAttributes, CharacterView } from './state-actions.ts'
export { restWithin } from './rest-actions.ts'
export { SettlementBook } from './settle.ts'
export {
  acceptanceOfQuest, contractRow, creditFact, offerFromQuest, projectRow,
  proficiencyOf, questRow, questState, recordWorkOnce, settlementOf,
} from './settlement.ts'
export type { SettlementInput, SettlementResult } from './settlement.ts'
export { StudioBook, BPS_TOTAL, escrowAccount, studioAccount } from './studio.ts'
export type { ContractInput, ContractRow, DecisionRow, StudioRow } from './studio.ts'
export { RunMetricBook } from './metrics.ts'
export type { MetricSummaryRow, RunMetricInput, RunMetricRow } from './metrics.ts'
export { PluginEconomyBook } from './plugin-economy.ts'
export { PluginSnapshotBook, contentHashesOf, snapshotRecordOf } from './plugin-snapshot-store.ts'
export type { PluginSnapshotPort, PluginSnapshotStoreDeps } from './plugin-snapshot-store.ts'
export { HostSnapshotSource } from './plugin-snapshot-source.ts'
export { capturePackage, factsOfSnapshot, materialize, scanPackage } from './plugin-snapshot-capture.ts'
export type { ScannedPackage, SnapshotCapture, SnapshotCaptureSettings, SnapshotSource } from './plugin-snapshot-capture.ts'
export { ensureModuleRoot, profileNodeModulesOf } from './plugin-snapshot-modules.ts'
export { snapshotBookOf, snapshotDirOf } from './plugin-snapshot-wiring.ts'
export type {
  AuthorWorkbench, ClaimView, FeedbackAction, FeedbackInput, FeedbackView, LicenseGrant, OfferPolicy, OfferView,
  OrderView, PluginCard, PluginDetail, PluginPurchaseResult, PluginRunKind, RefreshReport, TestCaseInput, TestCaseOutcome,
  TestCaseView, TrialLimits, TrialOutcome, TrialRunnerInput, TrialRunnerPort, TrialView, UpgradeResult, VersionInput,
} from './plugin-economy.ts'
export type { WorkbenchOffer } from './plugin-workbench.ts'
export type { LicenseScope } from './plugin-orders.ts'
export { PLUGIN_REVENUE_ACCOUNT } from './plugin-orders.ts'
export { EmptyPluginFacts, StaticPluginFacts, factsEntryOf, UNDECLARED_PERMISSIONS } from './plugin-facts.ts'
export type {
  OfferVersionSpec, PluginCompatibilityFact, PluginFactsEntry, PluginFactsPort, PluginFactsSnapshot,
  PluginPermissionFact, PluginSkillFact, PluginToolFact,
} from './plugin-facts.ts'
export { feedbackViewOf } from './plugin-feedback-model.ts'
export { privateFeedbackOf, publicFeedbackOf, publicFeedbackViewOf, shareFeedback } from './plugin-feedback-access.ts'
export type { FeedbackReader, PublicFeedbackView } from './plugin-feedback-access.ts'
export { KernelRunFacts } from './run-facts.ts'
export type { KernelFactsSource, RunFactPort, RunFactRun, RunFactGoal } from './run-facts.ts'
export { reportTestCaseOutcome, startTestCaseRun, testCaseViewOf } from './plugin-testcases.ts'
export { runnerInputOf, versionSpecOf } from './plugin-run-port.ts'
export { reportTrialOutcome, trialLimitsOf, trialViewOf } from './plugin-trials.ts'
export { migrateLegacyLicenses, migrationLicenseId, planLegacyLicenseMigration } from './plugin-migration.ts'
export type { LegacyLicenseMapping, MigrationPlan, MigrationReport, PendingMigration } from './plugin-migration.ts'
export { backfillLegacySkills, closeLegacyMarket, planOfferCurrentVersions, repairOfferCurrentVersions } from './legacy-cleanup.ts'
export type { BackfillSkillsReport, CloseMarketReport, ClosedListing, OfferVersionRepair } from './legacy-cleanup.ts'
export { BASE_TOOL_NAMES, isBaseHostPackage, isSellablePackageName, upgradeIsFree } from './plugin-rules.ts'
export type { OfferStatus } from './plugin-rules.ts'
export { GameWallet, SYSTEM_ACCOUNTS } from './wallet.ts'
export type { WalletTransfer, WalletView } from './wallet.ts'
export { CHARACTER_ENTITIES, CharacterSchema, CreditEventSchema, JournalSchema, PluginSnapshotSchema, QuestStateSchema } from './entities.ts'
export { repairLegacySchema, SchemaRepairError } from './schema-migration.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** The game character service. 游戏角色服务。 */
    gameCharacter: GameCharacterService
  }
}

/** The Loader entry: the service class is the plugin. Loader 入口：服务类即插件。 */
export default GameCharacterService
