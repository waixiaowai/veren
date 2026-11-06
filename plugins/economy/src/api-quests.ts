/**
 * The quest and settlement API: publish, claim, deliver, cancel, decide, recover.
 *
 * Every method forwards to the module that owns the rule; this file exists so a
 * page or a tool has one stable entry per action and no business logic leaks into
 * the surface.
 *
 * 任务与结算 API：发布、接取、交付、取消、裁决、恢复。
 *
 * 每个方法转发给拥有该规则的模块；本文件的存在只是让页面或工具每个动作有一个稳定入口，
 * 业务逻辑不泄漏到门面。
 *
 * @module @veren/economy/api-quests
 */

import type { EconomyDeliveryEntity, EconomyQuestEntity } from '@veren/economy-store'
import {
  cancelQuest, claimQuest, publishQuest, recoverQuests, requireQuest, submitDelivery,
} from './quests.ts'
import type { QuestInput } from './quests.ts'
import { readSettlement, settleQuest } from './settlement.ts'
import type { SettlementInput, SettlementView } from './settlement.ts'
import type { EconomyRuntime } from './runtime.ts'

/** The quest API surface. 任务 API 面。 */
export interface QuestsApi {
  /** Publish one funded quest, idempotent by key. 发布一条带资金的任务，按键幂等。 */
  publish(input: QuestInput): Promise<EconomyQuestEntity>
  /** Claim one open quest for one person. 一个人接取一条公开任务。 */
  claim(input: Parameters<typeof claimQuest>[1]): Promise<EconomyQuestEntity>
  /** Submit the delivery of one claimed quest. 提交一条已接取任务的交付。 */
  submit(input: Parameters<typeof submitDelivery>[1]): Promise<EconomyDeliveryEntity>
  /** Cancel one non-final quest as its publisher. 发布者取消未终局的任务。 */
  cancel(input: Parameters<typeof cancelQuest>[1]): Promise<EconomyQuestEntity>
  /** Read one quest. 读一条任务。 */
  read(input: { readonly questId: string }): Promise<EconomyQuestEntity>
  /** Decide, dispute or refund one quest. 裁决、争议或退款一条任务。 */
  settle(input: SettlementInput): Promise<SettlementView>
  /** Read one quest's settlement. 读一条任务的结算。 */
  settlement(input: { readonly questId: string }): Promise<SettlementView | undefined>
  /** Repair quests left funded by a crash. 修复崩溃遗留的已资助任务。 */
  recover(): Promise<number>
}

/**
 * Build the quest API over one runtime.
 * @param runtime - the runtime.
 * @returns the API.
 */
export function questsApi(runtime: EconomyRuntime): QuestsApi {
  return {
    publish: async input => await publishQuest(runtime, input),
    claim: async input => await claimQuest(runtime, input),
    submit: async input => await submitDelivery(runtime, input),
    cancel: async input => await cancelQuest(runtime, input),
    read: async input => await requireQuest(runtime, input.questId),
    settle: async input => await settleQuest(runtime, input),
    settlement: async input => await readSettlement(runtime, input.questId),
    recover: async () => await recoverQuests(runtime),
  }
}
