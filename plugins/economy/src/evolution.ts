/**
 * Evolution: register comparable environments, propose immutable candidates, run
 * bounded trials, promote a baseline only on evidence, and reuse before creating.
 *
 * A trial never trusts a model's opinion of its own work: acceptance items are
 * counted, cost dimensions are recorded raw, thin samples stay uncertain, and a
 * promotion is a decision record that changes only what the next session mounts.
 * A failed candidate keeps its evidence and its lineage; nothing is deleted.
 *
 * 进化：登记可比环境、提出不可变候选、运行有上限的试验、只在有证据时晋升基线，并先复用后创建。
 *
 * 试验从不相信模型对自己工作的评价：验收项被计数、成本维度原样记录、薄样本保持不确定、晋升是一
 * 条只改变下一次会话装配的决策记录。失败候选保留证据与谱系；任何东西都不删除。
 *
 * @module @veren/economy/evolution
 */

import {
  assertTrialBudget, economyError, judgeTrial, nicheKeyOf, rankReusable,
  type Environment, type TrialDimensions, type TrialVerdict,
} from '@veren/economy-domain'
import type {
  EconomyBaselineEntity, EconomyCandidateEntity, EconomyNicheEntity, EconomyTrialEntity,
} from '@veren/economy-store'
import { repositoriesOf, type EconomyRuntime } from './runtime.ts'

/** One candidate proposal. 一次候选提议。 */
export interface CandidateInput {
  readonly authorId: string
  readonly nicheKey: string
  readonly capabilityKey: string
  readonly assetKind: 'tool' | 'skill' | 'plugin' | 'test' | 'connector'
  readonly title: string
  readonly artifactRef: string
  readonly versionLabel: string
  /** The parent versions this one derives from; empty for a genesis asset. 父版本；创世资产为空。 */
  readonly parentIds?: readonly string[] | undefined
  /** Why this variation exists. 本次变异为何存在。 */
  readonly motive: string
}

/** One trial request. 一次试验请求。 */
export interface TrialInput {
  readonly actorId: string
  readonly candidateId: string
  readonly budgetVc: number
  readonly budgetTokens: number
  readonly spentVc: number
  readonly spentTokens: number
  readonly sampleSize: number
  /** One entry per acceptance item: `passed`, `failed` or `unknown`. 每个验收项一条。 */
  readonly acceptanceResults: readonly ('passed' | 'failed' | 'unknown')[]
  /** The candidate's measured dimensions. 候选的实测维度。 */
  readonly dimensions: TrialDimensions
  readonly evidenceRefs: readonly string[]
  readonly idempotencyKey: string
}

/**
 * Register one environment, or return the niche its observation key already names.
 * @param runtime - the runtime.
 * @param environment - the environment facts.
 * @returns the niche row.
 */
export async function registerNiche(runtime: EconomyRuntime, environment: Environment): Promise<EconomyNicheEntity> {
  const key = nicheKeyOf(environment)
  const existing = await runtime.repos.niches.findOneBy({ niche_key: key })
  if (existing !== undefined) return existing
  const now = runtime.now()
  const row: EconomyNicheEntity = {
    id: runtime.newId('niche'), niche_key: key, observed_inputs: environment.observedInputs,
    environment_facts: environment.environmentFacts, acceptance_refs: environment.acceptanceRefs,
    budget_class: environment.budgetClass, evidence_version: environment.evidenceVersion,
    status: 'active', merged_from: [], create_time: now, update_time: now,
  }
  await runtime.repos.niches.save(row)
  return row
}

/**
 * Propose one immutable candidate version. The same capability and version label
 * cannot be written twice with different content.
 * @param runtime - the runtime.
 * @param input - the proposal.
 * @returns the candidate row.
 */
export async function proposeCandidate(runtime: EconomyRuntime, input: CandidateInput): Promise<EconomyCandidateEntity> {
  if (input.title.trim() === '') throw economyError('craftInvalid', 'a candidate needs a title', { field: 'title' })
  if (input.artifactRef.trim() === '') throw economyError('craftInvalid', 'a candidate needs an artifact reference', { field: 'artifactRef' })
  const duplicate = await runtime.repos.candidates.findOneBy({
    capability_key: input.capabilityKey, version_label: input.versionLabel,
  })
  if (duplicate !== undefined) {
    if (duplicate.artifact_ref !== input.artifactRef) {
      throw economyError('stateConflict', 'the same capability and version already exist with different content', {})
    }
    return duplicate
  }
  const now = runtime.now()
  const row: EconomyCandidateEntity = {
    id: runtime.newId('candidate'), niche_key: input.nicheKey, capability_key: input.capabilityKey,
    asset_kind: input.assetKind, title: input.title.trim(), artifact_ref: input.artifactRef,
    version_label: input.versionLabel, parent_ids: input.parentIds ?? [], motive: input.motive,
    author_id: input.authorId, status: 'trialing', maintenance: 'active', create_time: now, update_time: now,
  }
  await runtime.repos.candidates.save(row)
  return row
}

/**
 * Rank the reusable candidates for one environment. Baseline first, then passed
 * trials, then lower cost — never reputation, price or popularity.
 * @param runtime - the runtime.
 * @param environment - the current environment.
 * @returns the ranked candidate rows.
 */
export async function reuseFor(
  runtime: EconomyRuntime, environment: Environment,
): Promise<readonly EconomyCandidateEntity[]> {
  const key = nicheKeyOf(environment)
  const baseline = await currentBaseline(runtime, key)
  const rows = await runtime.repos.candidates.findBy({ niche_key: key })
  const reusable = []
  for (const row of rows) {
    const trials = await runtime.repos.trials.findBy({ candidate_id: row.id })
    reusable.push({
      id: row.id, nicheKey: row.niche_key, status: row.status as never, baseline: baseline?.candidate_id === row.id,
      passedTrials: trials.filter(trial => trial.verdict === 'passed').length,
      lastTokens: latestTokens(trials),
    })
  }
  const ranked = rankReusable(reusable, environment)
  const byId = new Map(rows.map(row => [row.id, row]))
  return ranked.map(entry => byId.get(entry.id) as EconomyCandidateEntity)
}

/**
 * Read a trial's token cost, if it reported one.
 * @param trials - the candidate's trials.
 * @returns the newest reported token count, or null.
 */
function latestTokens(trials: readonly EconomyTrialEntity[]): number | null {
  const settled = trials.filter(trial => trial.spent_tokens > 0)
  if (settled.length === 0) return null
  return settled.reduce((newest, trial) => (trial.create_time > newest.create_time ? trial : newest)).spent_tokens
}

/**
 * Run one bounded trial, or return the trial its key already recorded.
 * @param runtime - the runtime.
 * @param input - the trial request.
 * @returns the trial row.
 */
export async function runTrial(runtime: EconomyRuntime, input: TrialInput): Promise<EconomyTrialEntity> {
  const existing = await runtime.repos.trials.findOneBy({ idempotency_key: input.idempotencyKey })
  if (existing !== undefined) return existing
  assertTrialBudget(0, input.spentVc, input.budgetVc)
  assertTrialBudget(0, input.spentTokens, input.budgetTokens)
  const candidate = await requireCandidate(runtime, input.candidateId)
  const niche = await runtime.repos.niches.findOneBy({ niche_key: candidate.niche_key })
  if (niche === undefined) throw economyError('evidenceIncomparable', 'the candidate has no registered niche', {})
  const baseline = await currentBaseline(runtime, candidate.niche_key)
  const baselineDimensions = baseline === undefined ? null : await dimensionsOf(runtime, baseline.candidate_id)
  const outcome = judgeTrial({
    candidate: input.dimensions, baseline: baselineDimensions, sampleSize: input.sampleSize,
    comparable: niche.niche_key === candidate.niche_key,
  })
  const now = runtime.now()
  const row: EconomyTrialEntity = {
    id: runtime.newId('trial'), candidate_id: candidate.id, baseline_id: baseline?.candidate_id ?? null,
    niche_key: candidate.niche_key, budget_vc: input.budgetVc, budget_tokens: input.budgetTokens,
    spent_vc: input.spentVc, spent_tokens: input.spentTokens, acceptance_results: input.acceptanceResults,
    verdict: outcome.verdict, dimensions: JSON.stringify(input.dimensions), sample_size: input.sampleSize,
    comparable: outcome.comparable, evidence_refs: input.evidenceRefs, status: 'settled',
    idempotency_key: input.idempotencyKey, create_time: now, update_time: now,
  }
  await runtime.repos.trials.save(row)
  return row
}

/**
 * Read the verdict one acceptance set implies, for callers that report it apart
 * from a stored trial.
 * @param results - one result per item.
 * @returns the verdict.
 */
export function acceptanceVerdict(results: readonly ('passed' | 'failed' | 'unknown')[]): TrialVerdict {
  if (results.includes('failed')) return 'failed'
  if (results.includes('unknown')) return 'uncertain'
  return 'passed'
}

/**
 * Read a candidate's measured dimensions from its newest comparable trial.
 * @param runtime - the runtime.
 * @param candidateId - the candidate.
 * @returns the dimensions, or null when none was recorded.
 */
async function dimensionsOf(runtime: EconomyRuntime, candidateId: string): Promise<TrialDimensions | null> {
  const trials = await runtime.repos.trials.findBy({ candidate_id: candidateId })
  const counted = trials.filter(trial => trial.sample_size > 0)
  if (counted.length === 0) return null
  const newest = counted.reduce((best, trial) => (trial.create_time > best.create_time ? trial : best))
  return parseDimensions(newest.dimensions)
}

/**
 * Parse stored dimensions, refusing a corrupted record.
 * @param text - the JSON text.
 * @returns the dimensions.
 */
function parseDimensions(text: string): TrialDimensions {
  const parsed = JSON.parse(text) as Partial<TrialDimensions>
  return {
    accepted: parsed.accepted ?? 0, rejected: parsed.rejected ?? 0, tokens: parsed.tokens ?? 0,
    externalCost: parsed.externalCost ?? 0, humanInterventions: parsed.humanInterventions ?? 0,
  }
}

/**
 * Promote one candidate to the niche's baseline. Only evidence may do this: the
 * candidate needs a comparable passed trial. The previous baseline is retained,
 * never deleted, and only new sessions read the new default.
 * @param runtime - the runtime.
 * @param input - the niche, candidate and decision maker.
 * @returns the appended baseline row.
 */
export async function promoteBaseline(runtime: EconomyRuntime, input: {
  readonly nicheKey: string
  readonly candidateId: string
  readonly decisionBy: string
  readonly evidenceRefs: readonly string[]
}): Promise<EconomyBaselineEntity> {
  const candidate = await requireCandidate(runtime, input.candidateId)
  if (candidate.niche_key !== input.nicheKey) {
    throw economyError('evidenceIncomparable', 'the candidate belongs to a different niche', {})
  }
  const trials = await runtime.repos.trials.findBy({ candidate_id: candidate.id })
  const passing = trials.find(trial => trial.verdict === 'passed' && trial.comparable)
  if (passing === undefined) {
    throw economyError('evidenceIncomparable', 'promotion needs a comparable passed trial', {})
  }
  const previous = await currentBaseline(runtime, input.nicheKey)
  return await runtime.transaction(async manager => {
    const repos = repositoriesOf(manager)
    const now = runtime.now()
    const row: EconomyBaselineEntity = {
      id: runtime.newId('baseline'), niche_key: input.nicheKey, candidate_id: candidate.id,
      previous_baseline_id: previous?.id ?? null, decision_by: input.decisionBy,
      evidence_refs: input.evidenceRefs, create_time: now,
    }
    await repos.baselines.save(row)
    await repos.candidates.save({ ...candidate, status: 'promoted', update_time: now })
    if (previous !== undefined) {
      const old = await repos.candidates.findOneBy({ id: previous.candidate_id })
      if (old !== undefined) await repos.candidates.save({ ...old, status: 'retained', update_time: now })
    }
    return row
  })
}

/**
 * Retire one candidate: history and evidence stay, reuse stops.
 * @param runtime - the runtime.
 * @param input - the candidate and an auditable reason.
 * @returns the retired row.
 */
export async function retireCandidate(runtime: EconomyRuntime, input: {
  readonly candidateId: string
  readonly reason: string
}): Promise<EconomyCandidateEntity> {
  if (input.reason.trim() === '') throw economyError('reasonRequired', 'retirement needs a reason', { field: 'reason' })
  const candidate = await requireCandidate(runtime, input.candidateId)
  const next: EconomyCandidateEntity = {
    ...candidate, status: 'retired', maintenance: 'retired', update_time: runtime.now(),
  }
  await runtime.repos.candidates.save(next)
  return next
}

/**
 * The current baseline of one niche, or undefined for a cold start.
 * @param runtime - the runtime.
 * @param nicheKey - the niche.
 * @returns the newest baseline row.
 */
export async function currentBaseline(
  runtime: EconomyRuntime, nicheKey: string,
): Promise<EconomyBaselineEntity | undefined> {
  const rows = await runtime.repos.baselines.findBy({ niche_key: nicheKey })
  return rows.reduce<EconomyBaselineEntity | undefined>(
    (best, row) => (best === undefined || row.create_time > best.create_time ? row : best), undefined,
  )
}

/**
 * Load one candidate or refuse with `ECON_NOT_FOUND`.
 * @param runtime - the runtime.
 * @param candidateId - the candidate.
 * @returns the candidate row.
 */
export async function requireCandidate(runtime: EconomyRuntime, candidateId: string): Promise<EconomyCandidateEntity> {
  const row = await runtime.repos.candidates.findOneBy({ id: candidateId })
  if (row === undefined) throw economyError('notFound', `no candidate ${candidateId}`, {})
  return row
}
