/**
 * The request bodies of the plugin-economy commands, split from the view vocabulary
 * so both files stay small. A request carries only what the mounted route reads; the
 * UI never adds a caller-supplied result or identity.
 *
 * 插件经济命令的请求体，与视图词汇分开以保持两个文件都小。请求只携带已挂载路由实际读取的字段；UI 绝不添加
 * 调用方提供的结果或身份。
 *
 * @module @veren/game-ui/client/plugin-requests
 */

import type { FeedbackKind } from './plugin-types.ts'

/** Buy or upgrade one exact version. 购买或升级一个精确版本。 */
export interface PurchaseRequest {
  readonly offerName: string
  readonly version: string
}

/** Put one offer on sale with its policy. 用一个商品的政策把它上架。 */
export interface PublishOfferRequest {
  readonly offerName: string
  /** Empty means the author's latest published version. 为空表示作者最新发布的版本。 */
  readonly version: string
  readonly priceVc: number
  readonly trialTokens: number
  readonly trialMinutes: number
  readonly upgradeNotes: string
}

/** The declaration one new version publishes. 一个新版本发布的声明。 */
export interface VersionRequest {
  readonly offerName: string
  readonly version: string
  readonly tools: readonly string[]
  readonly permissions: {
    readonly writesOutsideWorkspace: boolean
    readonly externalWrites: boolean
    readonly credentials: readonly string[]
    readonly network: readonly string[]
  }
  readonly compatibility: string
  readonly knownIssues: readonly string[]
  readonly changes: string
  readonly issues: readonly string[]
  readonly testEvidence: readonly string[]
  readonly tokenCost?: number
  readonly upgradeAdvice: string
}

/** One feedback submission; `isPublic` is the only way a report becomes public. 一次反馈提交；`isPublic` 是报告公开的唯一方式。 */
export interface FeedbackRequest {
  readonly offerName: string
  readonly version: string
  /** The real run that showed the problem; the server requires it for de-duplication. 暴露问题的真实 run；服务端要求它以去重。 */
  readonly runId: string
  readonly kind: FeedbackKind
  readonly title: string
  readonly body: string
  readonly isPublic: boolean
}

/** One test-case declaration; the result is never supplied by the caller. 一条测试案例声明；结果绝不由调用方提供。 */
export interface TestCaseRequest {
  readonly offerName: string
  readonly version: string
  readonly feedbackId?: string
  readonly steps: string
  readonly expected: string
}
