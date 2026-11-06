/**
 * Evolution rules: observation keys, controlled trials, reuse ranking and the
 * connector's permission boundary.
 *
 * Everything here is deterministic. The observation key is derived from the
 * environment facts, so "the same environment" is a computation rather than an
 * opinion; a trial is comparable only when the keys and acceptance references
 * match; reuse ranking uses counters and pass counts, never a model call. Sample
 * size is kept as evidence: a small sample is "uncertain", never "low quality".
 *
 * 进化规则：观察键、受控试验、复用排序与连接器的权限边界。
 *
 * 这里的一切都是确定性的。观察键由环境事实推导，因此「同一环境」是计算而不是看法；只有当键与
 * 验收引用都一致时试验才可比；复用排序只用计数与通过数，绝不调用模型。样本量保留为证据：
 * 小样本是「不确定」，永远不是「低质量」。
 *
 * @module @veren/economy-domain/evolution
 */

import { economyError } from './errors.ts'

/** The environment facts that define one comparable niche. 定义一个可比生态位的环境事实。 */
export interface Environment {
  /** The observed inputs the request is about. 请求涉及的观察输入。 */
  readonly observedInputs: readonly string[]
  /** The environment facts (data, tools, limits). 环境事实（数据、工具、限制）。 */
  readonly environmentFacts: readonly string[]
  /** The acceptance references the comparison uses. 比较使用的验收引用。 */
  readonly acceptanceRefs: readonly string[]
  /** The budget class, because different budgets are not comparable. 预算档位，不同预算不可比。 */
  readonly budgetClass: string
  /** The evidence version; a newer environment is a new key. 证据版本；更新的环境即新键。 */
  readonly evidenceVersion: string
}

/** Candidate version states. 候选版本状态。 */
export const CANDIDATE_STATUSES = ['trialing', 'promoted', 'retained', 'retired'] as const

/** One candidate version state. 一种候选版本状态。 */
export type CandidateStatus = (typeof CANDIDATE_STATUSES)[number]

/** Trial verdicts. 试验裁决。 */
export const TRIAL_VERDICTS = ['passed', 'failed', 'uncertain'] as const

/** One trial verdict. 一种试验裁决。 */
export type TrialVerdict = (typeof TRIAL_VERDICTS)[number]

/** The raw dimensions a trial records without collapsing into one score. 试验记录的原始维度，不压成单一分数。 */
export interface TrialDimensions {
  /** Acceptance items that passed. 通过的验收项。 */
  readonly accepted: number
  /** Acceptance items that failed. 失败的验收项。 */
  readonly rejected: number
  /** Total model tokens the run reported. 该次运行报告的模型 token 总量。 */
  readonly tokens: number
  /** External or human cost evidence, in its own unit. 外部或人工成本证据，单位自持。 */
  readonly externalCost: number
  /** Human interventions observed. 观察到的人工干预次数。 */
  readonly humanInterventions: number
}

/** One trial result. 一份试验结果。 */
export interface TrialOutcome {
  /** Whether the candidate and baseline are actually comparable. 候选与基线是否真的可比。 */
  readonly comparable: boolean
  /** The verdict; `uncertain` when evidence is thin. 裁决；证据不足时为不确定。 */
  readonly verdict: TrialVerdict
  /** The candidate's dimensions. 候选维度。 */
  readonly candidate: TrialDimensions
  /** The baseline's dimensions, when a baseline exists. 基线维度。 */
  readonly baseline: TrialDimensions | null
}

/** Below this sample count a passing comparison is uncertain, not a win. 低于该样本数的通过比较是不确定而不是胜利。 */
export const MIN_COMPARABLE_SAMPLES = 3

/**
 * Derive the observation key of one environment. Equal facts produce equal keys
 * regardless of input order, so grouping is structural.
 * @param environment - the environment facts.
 * @returns a stable key.
 */
export function nicheKeyOf(environment: Environment): string {
  const normalize = (values: readonly string[]): string => [...values].map(value => value.trim()).sort().join('\u001f')
  return [
    normalize(environment.observedInputs),
    normalize(environment.environmentFacts),
    normalize(environment.acceptanceRefs),
    environment.budgetClass.trim(),
    environment.evidenceVersion.trim(),
  ].join('\u001e')
}

/**
 * Whether two environments are comparable at all.
 * @param left - one environment.
 * @param right - another.
 * @returns true when their observation keys match.
 */
export function comparableEnvironments(left: Environment, right: Environment): boolean {
  return nicheKeyOf(left) === nicheKeyOf(right)
}

/**
 * Judge one trial from raw evidence.
 *
 * Acceptance is the gate: a rejected item fails the candidate outright. Any
 * failed acceptance item on the baseline is also incomparable evidence, because
 * a broken baseline cannot prove an improvement. Thin samples stay uncertain.
 * @param input - the candidate and baseline evidence plus the sample size.
 * @returns the outcome.
 */
export function judgeTrial(input: {
  readonly candidate: TrialDimensions
  readonly baseline: TrialDimensions | null
  readonly sampleSize: number
  readonly comparable: boolean
}): TrialOutcome {
  const { candidate, baseline, sampleSize, comparable } = input
  if (!comparable) return { comparable, verdict: 'uncertain', candidate, baseline }
  if (candidate.rejected > 0) return { comparable, verdict: 'failed', candidate, baseline }
  if (baseline === null) {
    return { comparable, verdict: sampleSize >= MIN_COMPARABLE_SAMPLES ? 'passed' : 'uncertain', candidate, baseline }
  }
  if (baseline.rejected > 0) return { comparable: false, verdict: 'uncertain', candidate, baseline }
  if (sampleSize < MIN_COMPARABLE_SAMPLES) return { comparable, verdict: 'uncertain', candidate, baseline }
  const candidateBetter = candidate.tokens <= baseline.tokens
    && candidate.humanInterventions <= baseline.humanInterventions
    && candidate.externalCost <= baseline.externalCost
  const strictlyBetter = candidate.tokens < baseline.tokens
    || candidate.humanInterventions < baseline.humanInterventions
    || candidate.externalCost < baseline.externalCost
  return { comparable, verdict: candidateBetter && strictlyBetter ? 'passed' : 'failed', candidate, baseline }
}

/**
 * Assert one trial's extra spend still fits its preset ceiling.
 * @param spent - the spend so far.
 * @param additional - the requested additional spend.
 * @param budget - the preset ceiling.
 * @throws EconomyError `ECON_TRIAL_BUDGET_EXCEEDED` when it does not fit.
 */
export function assertTrialBudget(spent: number, additional: number, budget: number): void {
  if (!Number.isSafeInteger(budget) || budget < 0) throw economyError('amountInvalid', 'a trial budget must be a non-negative integer', { field: 'budget' })
  if (spent + additional > budget) {
    throw economyError('trialBudgetExceeded', `trial budget ${String(budget)} is exhausted`, {
      field: 'budget', extra: { spent, additional },
    })
  }
}

/** One reusable candidate as ranking reads it. 复用排序读取的一个候选。 */
export interface ReusableCandidate {
  readonly id: string
  readonly nicheKey: string
  readonly status: CandidateStatus
  /** Whether this candidate is the niche's current baseline. 该候选是否为当前生态位基线。 */
  readonly baseline: boolean
  /** How many comparable trials passed. 通过的可比试验数。 */
  readonly passedTrials: number
  /** The most recent token cost, when known. 最近一次 token 成本。 */
  readonly lastTokens: number | null
}

/**
 * Rank reusable assets for one environment: baseline first, then passed trials,
 * then lower cost. No model call, no reputation, no popularity.
 * @param candidates - the candidates.
 * @param environment - the current environment.
 * @returns the ranked candidates, unusable ones excluded.
 */
export function rankReusable(
  candidates: readonly ReusableCandidate[], environment: Environment,
): readonly ReusableCandidate[] {
  const key = nicheKeyOf(environment)
  return candidates
    .filter(candidate => candidate.nicheKey === key && candidate.status !== 'retired')
    .sort((left, right) => {
      if (left.baseline !== right.baseline) return left.baseline ? -1 : 1
      if (left.passedTrials !== right.passedTrials) return right.passedTrials - left.passedTrials
      return (left.lastTokens ?? Number.MAX_SAFE_INTEGER) - (right.lastTokens ?? Number.MAX_SAFE_INTEGER)
    })
}

/** Connector access modes. 连接器访问方式。 */
export const CONNECTOR_MODES = ['read-only', 'write'] as const

/** One connector access mode. 一种连接器访问方式。 */
export type ConnectorMode = (typeof CONNECTOR_MODES)[number]

/** The risk classes an external request may carry. 外界请求可能携带的风险类别。 */
export const EXPLORATION_RISKS = ['read', 'write', 'credential', 'install', 'payment'] as const

/** One exploration risk class. 一种探索风险类别。 */
export type ExplorationRisk = (typeof EXPLORATION_RISKS)[number]

/** One exploration decision. 一种探索决定。 */
export interface ExplorationDecision {
  /** `approved` runs now, `pending-approval` waits for a human, `denied` refuses. 立即执行、等待人工、拒绝。 */
  readonly status: 'approved' | 'pending-approval' | 'denied'
  /** The stable reason, for audit. 稳定原因，供审计。 */
  readonly reason: string
}

/**
 * Decide whether one exploration may run now, wait for a human, or be refused.
 *
 * Read-only connectors may read their declared targets inside their budget.
 * Anything that writes, reads credentials, installs software or pays waits for
 * explicit human approval; leaving the declared targets is refused outright.
 * @param input - the connector and the request.
 * @returns the decision.
 */
export function decideExploration(input: {
  readonly mode: ConnectorMode
  readonly status: 'active' | 'revoked'
  readonly allowedTargets: readonly string[]
  readonly target: string
  readonly risk: ExplorationRisk
  readonly estimatedTokens: number
  readonly tokenBudget: number
}): ExplorationDecision {
  if (input.status !== 'active') return { status: 'denied', reason: 'connector is revoked' }
  if (!input.allowedTargets.includes(input.target)) return { status: 'denied', reason: 'target is outside the declared scope' }
  if (input.estimatedTokens > input.tokenBudget) return { status: 'denied', reason: 'request exceeds the connector budget' }
  if (input.risk !== 'read') return { status: 'pending-approval', reason: `${input.risk} needs explicit human approval` }
  if (input.mode !== 'read-only' && input.mode !== 'write') return { status: 'denied', reason: 'unknown connector mode' }
  return { status: 'approved', reason: 'read-only request inside the declared scope' }
}
