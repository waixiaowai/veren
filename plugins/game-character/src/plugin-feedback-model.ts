/**
 * Feedback model: the stored report shape as callers read it. Kept apart from the commands and
 * the visibility surface so each module owns one concern and stays within the size rule.
 *
 * 反馈模型：调用方读到的反馈行形状。与命令和可见性面分开，使每个模块只负责一件事并保持体积规则。
 *
 * @module @veren/game-character/plugin-feedback-model
 */

import type { PluginFeedbackEntity } from './entities.ts'

/** One feedback report as callers read it. 调用方读到的反馈。 */
export interface FeedbackView {
  readonly id: string
  readonly offerName: string
  readonly version: string
  readonly reporter: string
  readonly authorPerson: string
  readonly runId: string
  readonly trialId?: string
  readonly kind: string
  readonly title: string
  readonly body: string
  readonly status: string
  readonly resolution: string
  readonly visibility: string
  /** The case version that proved the fix; empty until resolved. 证明修复的案例版本；解决前为空。 */
  readonly fixedVersion: string
  readonly sharedAt: number
  readonly createTime: number
}

/** Map one feedback row onto its view. 把反馈行映射为视图。 */
export function feedbackViewOf(row: PluginFeedbackEntity): FeedbackView {
  return {
    id: row.id, offerName: row.offer_name, version: row.version, reporter: row.reporter,
    authorPerson: row.author_person, runId: row.run_id, ...row.trial_id === '' ? {} : { trialId: row.trial_id },
    kind: row.kind, title: row.title, body: row.body, status: row.status, resolution: row.resolution,
    visibility: row.visibility, fixedVersion: row.fixed_version,
    sharedAt: Number(row.shared_at), createTime: Number(row.create_time),
  }
}
