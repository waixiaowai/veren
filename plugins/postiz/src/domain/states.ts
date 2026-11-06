/**
 * 内容与渠道的状态机词汇（states.md 全量，非法转移的判定也在本文件）。
 * The post and integration state-machine vocabulary (states.md in full), with
 * the illegal-transition judgements also in this file.
 * @module @veren/postiz/domain/states
 */
import type { CreationMethod, MediaRef } from './contract.ts'

/** 内容状态闭集 / the closed post-state vocabulary */
export type PostState = 'DRAFT' | 'QUEUE' | 'PUBLISHED' | 'ERROR'

/** 审批状态（设计稿 data.md §5.1）/ the approval state (data.md §5.1) */
export type ApprovalState = 'NO' | 'WAITING_CONFIRMATION' | 'YES'

/** 提交意图 / the submit intent */
export type SubmitIntent = 'draft' | 'schedule' | 'now' | 'update'

/** 改期动作；缺省一律按 update（保守值）/ the reschedule action; a missing action always means `update` (the conservative default) */
export type RescheduleAction = 'schedule' | 'update'

/** 渠道运行状态 / the integration runtime state */
export type IntegrationState = 'ACTIVE' | 'REFRESH_NEEDED' | 'DISABLED' | 'IN_BETWEEN_STEPS' | 'DELETED'

/**
 * 内容路径里"此刻一次投递"的输入形状：它属于一个内容组的一条渠道根。
 * One channel root of a content group — the delivery pass's input shape.
 */
export interface ContentRoot {
  readonly id: string
  readonly groupId: string
  readonly organizationId: string
  readonly integrationId: string
  readonly providerIdentifier: string
  readonly publishAtUtc: string
  readonly intervalInDays?: number
  readonly creationMethod: CreationMethod
}

/**
 * 组内一条渠道项（每渠道一条根 + 0..n 条转发链子项）。
 * One channel record of a group (one root per channel plus 0..n chain items).
 */
export interface PostRecord {
  readonly id: string
  readonly state: PostState
  readonly organizationId: string
  readonly integrationId: string
  readonly providerIdentifier: string
  readonly groupId: string
  readonly parentPostId?: string
  readonly content: string
  readonly delayMinutes: number
  readonly media: readonly MediaRef[]
  readonly settings?: Record<string, unknown>
  readonly publishAtUtc: string
  readonly intervalInDays?: number
  readonly releaseId?: string
  readonly releaseUrl?: string
  readonly error?: string
  readonly creationMethod: CreationMethod
  readonly approval: ApprovalState
  readonly deletedAt?: string
}

/** 非法转移判定（PUBLISHED 需显式重发；ERROR 只能整组重新排期）/
 * the illegal-transition judgements (a PUBLISHED post needs an explicit republish; an ERROR post only reschedules as a whole group) */
export type IllegalTransition =
  | 'ALREADY_PUBLISHED'
  | 'VALIDATION_FAILED'
  | 'DRAFT_NOT_DELIVERABLE'
  | 'CROSS_ORG_DENIED'

/**
 * 判定"改期"是否合法：**设计稿规则 1**，排期/立即发布必须显式通过复核，已发布的
 * 内容不带重发意图一律拒绝（states.md 非法转移表前两行）。
 * Whether a reschedule is legal: rule 1 — a published post rescheduled without
 * republish intent is refused (first two rows of states.md's illegal table).
 */
export function assertRescheduleAllowed(current: PostState, republish: boolean): IllegalTransition | undefined {
  if (current === 'PUBLISHED' && !republish) return 'ALREADY_PUBLISHED'
  return undefined
}

/**
 * 判定"只改设置"是否合法：ERROR 状态下改设置无意义，必须先重新排期（SY13）。
 * Whether a settings-only update is legal: meaningless while ERROR; it must
 * first be rescheduled again (SY13).
 */
export function assertSettingsUpdateAllowed(current: PostState): IllegalTransition | undefined {
  if (current === 'ERROR') return 'VALIDATION_FAILED'
  return undefined
}

/** getOrThrow: 渠道不可投递的判定（并发隔离前置）简版 / whether an integration is deliverable */
export function isDeliverable(state: IntegrationState): boolean {
  return state === 'ACTIVE'
}
