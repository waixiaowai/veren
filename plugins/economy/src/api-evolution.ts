/**
 * The evolution and connector API: environments, candidates, trials, baselines
 * and controlled external exploration.
 *
 * Two surfaces rather than one because their permissions differ: proposing and
 * trying needs budget and evidence, while external access needs a scope decision
 * that only a human may widen.
 *
 * 进化与连接器 API：环境、候选、试验、基线与受控外界探索。
 *
 * 两个面而不是一个，因为权限不同：提议与试验需要预算和证据，而外界访问需要只有人才能扩大的
 * 范围决定。
 *
 * @module @veren/economy/api-evolution
 */

import type { Environment, TrialDimensions, TrialVerdict } from '@veren/economy-domain'
import type {
  EconomyBaselineEntity, EconomyCandidateEntity, EconomyConnectorEntity, EconomyExplorationEntity,
  EconomyNicheEntity, EconomyTrialEntity,
} from '@veren/economy-store'
import { acceptanceVerdict, currentBaseline, proposeCandidate, promoteBaseline, registerNiche, retireCandidate, reuseFor, runTrial } from './evolution.ts'
import type { CandidateInput, TrialInput } from './evolution.ts'
import {
  completeExploration, decideExplorationRequest, registerConnector, requestExploration, requireExploration,
  revokeConnector,
} from './connector.ts'
import type { ConnectorInput, ExplorationInput } from './connector.ts'
import type { EconomyRuntime } from './runtime.ts'

/** The evolution API surface. 进化 API 面。 */
export interface EvolutionApi {
  /** Register one environment, or return its existing niche. 登记环境，或返回既有生态位。 */
  registerNiche(input: Environment): Promise<EconomyNicheEntity>
  /** Propose one immutable candidate version. 提出一个不可变候选版本。 */
  propose(input: CandidateInput): Promise<EconomyCandidateEntity>
  /** Rank reusable candidates for one environment. 为某个环境排序可复用候选。 */
  reuse(input: Environment): Promise<readonly EconomyCandidateEntity[]>
  /** Run one bounded trial. 运行一次有上限的试验。 */
  trial(input: TrialInput): Promise<EconomyTrialEntity>
  /** Promote a candidate that has a comparable passed trial. 晋升有可比通过试验的候选。 */
  promote(input: Parameters<typeof promoteBaseline>[1]): Promise<EconomyBaselineEntity>
  /** Retire one candidate without deleting its evidence. 退役候选但保留证据。 */
  retire(input: Parameters<typeof retireCandidate>[1]): Promise<EconomyCandidateEntity>
  /** Read the current baseline of one niche. 读某生态位的当前基线。 */
  baseline(input: { readonly nicheKey: string }): Promise<EconomyBaselineEntity | undefined>
  /** The verdict an acceptance set implies, without writing anything. 只读裁决。 */
  verdictOf(input: { readonly results: readonly ('passed' | 'failed' | 'unknown')[] }): TrialVerdict
  /** Parse one candidate's recorded dimensions for a report. 解析候选记录的维度。 */
  dimensions(input: { readonly trial: EconomyTrialEntity }): TrialDimensions
}

/** The connector API surface. 连接器 API 面。 */
export interface ConnectorApi {
  /** Register one revocable connector. 登记一个可退役连接器。 */
  register(input: ConnectorInput): Promise<EconomyConnectorEntity>
  /** Request one exploration inside the connector's scope. 在连接器范围内请求探索。 */
  explore(input: ExplorationInput): Promise<EconomyExplorationEntity>
  /** Decide one pending exploration as its human approver. 人工决定待批准探索。 */
  decide(input: Parameters<typeof decideExplorationRequest>[1]): Promise<EconomyExplorationEntity>
  /** Complete one approved exploration with sourced evidence. 用有出处证据完成探索。 */
  complete(input: Parameters<typeof completeExploration>[1]): Promise<EconomyExplorationEntity>
  /** Revoke one connector. 退役连接器。 */
  revoke(input: Parameters<typeof revokeConnector>[1]): Promise<EconomyConnectorEntity>
  /** Read one exploration. 读一次探索。 */
  read(input: { readonly explorationId: string }): Promise<EconomyExplorationEntity>
}

/**
 * Build the evolution API over one runtime.
 * @param runtime - the runtime.
 * @returns the API.
 */
export function evolutionApi(runtime: EconomyRuntime): EvolutionApi {
  return {
    registerNiche: async input => await registerNiche(runtime, input),
    propose: async input => await proposeCandidate(runtime, input),
    reuse: async input => await reuseFor(runtime, input),
    trial: async input => await runTrial(runtime, input),
    promote: async input => await promoteBaseline(runtime, input),
    retire: async input => await retireCandidate(runtime, input),
    baseline: async input => await currentBaseline(runtime, input.nicheKey),
    verdictOf: input => acceptanceVerdict(input.results),
    dimensions: input => JSON.parse(input.trial.dimensions) as TrialDimensions,
  }
}

/**
 * Build the connector API over one runtime.
 * @param runtime - the runtime.
 * @returns the API.
 */
export function connectorApi(runtime: EconomyRuntime): ConnectorApi {
  return {
    register: async input => await registerConnector(runtime, input),
    explore: async input => await requestExploration(runtime, input),
    decide: async input => await decideExplorationRequest(runtime, input),
    complete: async input => await completeExploration(runtime, input),
    revoke: async input => await revokeConnector(runtime, input),
    read: async input => await requireExploration(runtime, input.explorationId),
  }
}
