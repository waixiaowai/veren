/**
 * The governance API: patron budgets, model usage, published parameters and the
 * negotiation-to-revision path.
 *
 * This is the surface a user page and an operator page share. It exposes no
 * method that mints money, raises a limit on a person's behalf, or applies a
 * proposal without the counterparty's prior acceptance.
 *
 * 治理 API：用户预算、模型用量、已发布参数，以及从协商到新版本的路径。
 *
 * 这是用户页面与运营页面共用的门面。它不暴露任何替人增发、替人提额、或在对方接受前就应用提议
 * 的方法。
 *
 * @module @veren/economy/api-governance
 */

import type {
  EconomyAllowanceEntity, EconomyApprovalEntity, EconomyNegotiationEntity, EconomyParametersEntity,
  EconomyQuestEntity, EconomySessionBindingEntity, EconomyUsageEntity,
} from '@veren/economy-store'
import type { AllowanceInput } from './patron.ts'
import { budgetOf, recordUsage, setAllowance, fundPerson, decideApproval } from './patron.ts'
import type { BudgetView } from './patron.ts'
import { guardTokenBudget, healthOf, parametersOf, setParameters } from './policy.ts'
import type { EconomyHealth } from './policy.ts'
import { bindSession, recordSessionUsage, sessionBindingOf } from './session-usage.ts'
import type { BindSessionInput, SessionUsageInput } from './session-usage.ts'
import { applyProposal, decideProposal, propose } from './social.ts'
import type { ProposalInput } from './social.ts'
import type { Receipt } from './types.ts'
import type { EconomyRuntime } from './runtime.ts'

/** The patron API surface. 用户 API 面。 */
export interface PatronApi {
  /** Create or replace one user's budget for one person. 创建或替换用户给某个人的预算。 */
  setAllowance(input: AllowanceInput): Promise<EconomyAllowanceEntity>
  /** Transfer user money into a person's account. 把用户资金转入个人账户。 */
  fund(input: Parameters<typeof fundPerson>[1]): Promise<Receipt>
  /** Decide one pending approval as the granting user. 授权用户决定一条待批准。 */
  approve(input: Parameters<typeof decideApproval>[1]): Promise<EconomyApprovalEntity>
  /** Record one model-usage aggregate. 记录一份模型用量归集。 */
  recordUsage(input: Parameters<typeof recordUsage>[1]): Promise<EconomyUsageEntity>
  /** Read one person's budget and usage. 读一个人的预算与用量。 */
  budget(input: { readonly personId: string; readonly controllerId: string; readonly since: number }): Promise<BudgetView>
  /** Bind one model session to the person it acts for. 把一个模型会话绑定到它执行的主体。 */
  bindSession(input: BindSessionInput): Promise<EconomySessionBindingEntity>
  /** Read one session's binding. 读一个会话的绑定。 */
  sessionBinding(input: { readonly sessionId: string }): Promise<EconomySessionBindingEntity | undefined>
  /** Attribute one cumulative sample to a bound session's person. 把一份累计样本归到已绑定会话的主体。 */
  recordSessionUsage(input: SessionUsageInput): Promise<EconomyUsageEntity | undefined>
}

/** The policy API surface. 政策 API 面。 */
export interface PolicyApi {
  /** Read the newest parameters. 读最新参数。 */
  parameters(): Promise<EconomyParametersEntity>
  /** Publish a new parameter version. 发布新参数版本。 */
  setParameters(input: Parameters<typeof setParameters>[1]): Promise<EconomyParametersEntity>
  /** Compute the aggregate health snapshot. 计算聚合健康快照。 */
  health(): Promise<EconomyHealth>
  /** Assert one model call fits a token budget. 断言一次模型调用在 token 预算内。 */
  guardTokenBudget(input: Parameters<typeof guardTokenBudget>[1]): Promise<boolean>
}

/** The negotiation API surface. 协商 API 面。 */
export interface SocialApi {
  /** Record one proposal against one revision. 针对某个版本记录一条提议。 */
  propose(input: ProposalInput): Promise<EconomyNegotiationEntity>
  /** Accept or reject one proposal as the counterparty. 对方接受或拒绝一条提议。 */
  decide(input: Parameters<typeof decideProposal>[1]): Promise<EconomyNegotiationEntity>
  /** Apply an accepted proposal, writing a new quest revision. 应用已接受的提议，写入新任务版本。 */
  apply(input: Parameters<typeof applyProposal>[1]): Promise<EconomyQuestEntity>
}

/**
 * Build the patron API over one runtime.
 * @param runtime - the runtime.
 * @returns the API.
 */
export function patronApi(runtime: EconomyRuntime): PatronApi {
  return {
    setAllowance: async input => await setAllowance(runtime, input),
    fund: async input => await fundPerson(runtime, input),
    approve: async input => await decideApproval(runtime, input),
    recordUsage: async input => await recordUsage(runtime, input),
    budget: async input => await budgetOf(runtime, input.personId, input.controllerId, input.since),
    bindSession: async input => await bindSession(runtime, input),
    sessionBinding: async input => await sessionBindingOf(runtime, input.sessionId),
    recordSessionUsage: async input => await recordSessionUsage(runtime, input),
  }
}

/**
 * Build the policy API over one runtime.
 * @param runtime - the runtime.
 * @returns the API.
 */
export function policyApi(runtime: EconomyRuntime): PolicyApi {
  return {
    parameters: async () => await parametersOf(runtime),
    setParameters: async input => await setParameters(runtime, input),
    health: async () => await healthOf(runtime),
    guardTokenBudget: async input => await guardTokenBudget(runtime, input),
  }
}

/**
 * Build the negotiation API over one runtime.
 * @param runtime - the runtime.
 * @returns the API.
 */
export function socialApi(runtime: EconomyRuntime): SocialApi {
  return {
    propose: async input => await propose(runtime, input),
    decide: async input => await decideProposal(runtime, input),
    apply: async input => await applyProposal(runtime, input),
  }
}
