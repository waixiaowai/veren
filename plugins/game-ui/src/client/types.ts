/**
 * The response vocabulary of the game routes that remain after the plugin-economy
 * move: the session, the person directory, quests, metrics, studios and contracts,
 * the character (attributes, skills, works, projects) and the derived plan. The
 * panel renders these facts and owns no rule.
 *
 * 插件经济改造后仍保留的游戏路由响应词汇：会话、人物目录、委托、指标、工作室与合同、角色（属性、技能、作品、
 * 项目）以及推导计划。面板只渲染这些事实，不拥有任何规则。
 *
 * @module @veren/game-ui/client/types
 */

import type { LicenseGrant } from './plugin-types.ts'

/** One character attribute set. 一组角色属性。 */
export interface Attributes {
  readonly energy: number
  readonly focus: number
  readonly credit: number
  readonly mood: number
}

/** The public state of one character. Skills are no longer stored on the character; they come from its plugin licenses. 一个角色的公开状态。技能不再存于角色行，而来自其插件授权。 */
export interface CharacterState {
  readonly personId: string
  readonly names: string
  readonly profession: string
  readonly attributes: Attributes
  readonly proficiency: Readonly<Record<string, number>>
}

/** How one request proved who it is. 一次请求如何证明自己是谁。 */
export interface Principal {
  readonly source: string
  readonly personId: string
  readonly canActForAny: boolean
}

/** The answer of the session route: who the tab is and whether it has a character. 会话路由的答复：这个页签是谁、有没有角色。 */
export interface SessionView {
  readonly principal: Principal
  readonly character: CharacterState | null
}

/** One person from the host's agent-person directory. 宿主 agent-person 目录中的一个人。 */
export interface PersonRow {
  readonly id: string
  readonly name: string
  readonly profession: string
  readonly professions: readonly string[]
  /** Whether the person has left service; a departed person cannot be named. 是否已离职；离职者不可被点名。 */
  readonly departed: boolean
}

/** One quest as the routes return it. 路由返回的一份委托。 */
export interface QuestRow {
  readonly id: string
  readonly title: string
  readonly description: string
  readonly profession: string
  readonly difficulty: number
  readonly energyCost: number
  readonly minCredit: number
  readonly rewardVc: number
  readonly acceptance: readonly string[]
  readonly status: string
}

/** One metric summary row. 一行指标汇总。 */
export interface MetricRow {
  readonly goalTitle: string
  readonly runs: number
  readonly successes: number
  readonly averageDurationMs: number
  readonly averageTokens: number
}

/** One skill a licensed plugin declares, exactly as the plan route projects it. 一份授权插件声明的技能，与计划路由投影一致。 */
export interface PlanSkill {
  readonly id: string
  readonly name: string
  /** The offer that granted the skill. 授予该技能的商品。 */
  readonly plugin: string
  readonly levelSteps: Readonly<Record<string, readonly string[]>>
  readonly budgetBp?: number
  readonly checks?: readonly string[]
}

/** The plan of one character: the host's base tools plus every tool and skill its plugin licenses grant. 一个角色的计划：宿主基础工具加上其插件授权授予的全部工具与技能。 */
export interface PlanView {
  readonly personId: string
  readonly tools: readonly string[]
  readonly skills: readonly PlanSkill[]
  readonly licenses: readonly LicenseGrant[]
  /** Optional plan facts a budget-aware route may add; rendered only when present. 预算感知路由可能补充的可选事实；仅在存在时渲染。 */
  readonly steps?: readonly string[]
  readonly checks?: readonly string[]
  readonly budget?: number
  readonly fingerprint?: string
}

/** The wallet answer of one character. 一个角色的钱包答复。 */
export interface WalletView {
  readonly ownerId: string
  readonly available: number
}

/** One studio summary. 一个工作室摘要。 */
export interface StudioRow {
  readonly id: string
  readonly name: string
  readonly owner: string
}

/** One studio member. 一名工作室成员。 */
export interface MemberRow {
  readonly personId: string
  readonly role: string
}

/** One studio decision. 一条工作室决议。 */
export interface DecisionRow {
  readonly id: string
  readonly studioId: string
  readonly title: string
  readonly proposer: string
  readonly amount: number
  readonly recipient: string
  readonly status: string
  readonly approver: string
}

/** One studio contract. 一份工作室合同。 */
export interface ContractRow {
  readonly id: string
  readonly studioId: string
  readonly title: string
  readonly organizer: string
  readonly worker: string
  readonly reviewer: string
  readonly totalVc: number
  readonly workerBps: number
  readonly reviewerBps: number
  readonly status: string
}

/** The private book of one studio: stock, members, decisions and contracts. 一个工作室的私有簿：库存、成员、决议与合同。 */
export interface StudioDetail {
  readonly stock: Readonly<Record<string, number>>
  readonly members: readonly MemberRow[]
  readonly decisions: readonly DecisionRow[]
  readonly contracts: readonly ContractRow[]
}

/** One delivered work of the character. 角色的一件交付作品。 */
export interface WorksRow {
  readonly id: string
  readonly goalId: string
  readonly title: string
  readonly workspace: string
  readonly evidence: readonly string[]
}

/** One project of the character. 角色的一个项目。 */
export interface ProjectRow {
  readonly id: string
  readonly title: string
  readonly kind: string
  readonly workspace: string
  readonly status: string
}

/** What one take-and-run command answers: the goal and run that now own the work. 一次接取并派发命令的答复：拥有这份工作的目标与运行。 */
export interface StartWorkResult {
  readonly goal: { readonly id: string; readonly title: string; readonly status: string }
  readonly run: { readonly id: string; readonly state: string }
}

/** One goal this panel started and can still stop. 本面板启动、仍可停止的一个目标。 */
export interface ActiveWork {
  readonly goalId: string
  readonly title: string
}
