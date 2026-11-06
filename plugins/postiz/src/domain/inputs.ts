/**
 * 提交与排期的输入形状（authoring.md / scheduling.md 契约的调用方视图）。
 * authoring.ts 用它们组包，scheduling.ts 决定时刻语义；本文只放类型与常量。
 * The input shapes of submission and scheduling (the caller's view of the
 * authoring.md / scheduling.md contracts). Only types and constants here —
 * authoring.ts composes them, scheduling.ts decides the time semantics.
 * @module @veren/postiz/domain/inputs
 */
import type { ChannelSettings, CreationMethod, MediaRef } from './contract.ts'
import type { RescheduleAction, SubmitIntent } from './states.ts'

/**
 * 一条转发链项（主帖之后的一条后续）。
 * One chain item after the root post.
 */
export interface ChainItemInput {
  readonly id?: string
  readonly content: string
  readonly delayMinutes: number
  readonly media: readonly MediaRef[]
}

/**
 * 一条渠道提交（按渠道独立改写、独立设置）。
 * One channel submission (independent rewrite and settings per channel).
 */
export interface ChannelSubmission {
  readonly integrationId: string
  readonly settings: ChannelSettings
  readonly items: readonly ChainItemInput[]
}

/**
 * 一次提交的完整输入：一份内容展开为一个内容组，组内每渠道一条根记录。
 * The full submission input: one piece of content expands into one content
 * group, with one root record per channel.
 */
export interface SubmitInput {
  readonly organizationId: string
  readonly intent: SubmitIntent
  readonly publishAt: string
  readonly group?: string
  readonly shortLinks: boolean
  readonly republish?: boolean
  /** 重复间隔（天）：组级属性，落库到每条根行 / the repeat interval (days): a group-level fact landed onto every root */
  readonly intervalInDays?: number
  readonly creationMethod: CreationMethod
  readonly channels: readonly ChannelSubmission[]
}

/**
 * 提交结果：内容组标识 + 每渠道根标识 + 状态。
 * The submission result: the group id, one root id per channel, and the state.
 */
export interface SubmitResult {
  readonly group: string
  readonly rootPostIds: readonly string[]
  readonly publishAtUtc: string
  readonly state: 'DRAFT' | 'QUEUE'
  readonly workflowStarted: boolean
}

/** 作业登记面（scheduling 的 workflows；实现接 @veren/effects）/
 * the workflow registration face (scheduling's workflows; the impl binds @veren/effects) */
export interface WorkflowRegistry {
  /** 重复登记=替换；返回是否成功（false=登记失败走补偿扫描）*/
  start(rootPostId: string, publishAtUtc: string): Promise<boolean>
  terminateByPostId(rootPostId: string): Promise<void>
}

/** 时隙建议（scheduling.md 契约 SlotSuggestion）/ the slot suggestion */
export interface SlotSuggestion {
  readonly publishAtUtc: string
  readonly integrationId?: string
  readonly basis: 'configured' | 'fallback'
}

/** 一次排期请求（改期/排期统一入口）/ one scheduling request (the unified reschedule entry) */
export interface ScheduleRequest {
  readonly organizationId: string
  readonly rootPostId: string
  readonly publishAt: string
  readonly action?: RescheduleAction
  readonly republish?: boolean
}

/** 一次排期结果 / the scheduling result */
export interface ScheduleResult {
  readonly publishAtUtc: string
  readonly state: 'DRAFT' | 'QUEUE' | 'PUBLISHED' | 'ERROR'
  readonly workflowId: string
  readonly workflowStarted: boolean
}

/** 渠道运行时视图（delivery 与 scheduling 共用）/ the integration runtime view shared by delivery and scheduling */
export interface IntegrationRuntime {
  readonly id: string
  readonly organizationId: string
  readonly providerIdentifier: string
  readonly internalId: string
  readonly name: string
  readonly state: 'ACTIVE' | 'REFRESH_NEEDED' | 'DISABLED' | 'IN_BETWEEN_STEPS' | 'DELETED'
  readonly token: string
  readonly disabled: boolean
  readonly refreshNeeded: boolean
  readonly postingTimes: readonly number[]
}

/**
 * 投递载荷（effects 行的 JSON 体；stage 步进即可重启续传）。
 * The delivery payload (the effects row's JSON body; the staged step resumes after a restart).
 */
export interface DeliveryPayload {
  readonly rootPostId: string
  readonly stage: 'timer' | 'send' | 'pending' | 'finalize' | 'chain'
  readonly chainIndex?: number
  readonly pendingToken?: string
  readonly checks?: number
  /** chain / repeat 阶段的到期时刻（幂等等待）/ the chain/repeat stage's due moment (idempotent waiting) */
  readonly dueAtUtc?: string
  /** 已发布的平台 id（链条回复的目标）/ the published platform id (the chain's reply target) */
  readonly parentPlatformId?: string
}

/** 时隙建议的输入（slots 算法的参数化形状）/ the slot-suggestion input (the slots algorithm's parameter shape) */
export interface SlotInput {
  readonly postingTimes: readonly number[]
  readonly takenMomentsUtc: readonly string[]
  readonly fromUtc: string
  readonly nowMs: number
}
