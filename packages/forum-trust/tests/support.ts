/**
 * Re-exports what the trust tests need, so each spec imports from one place.
 * 再导出治理测试需要的内容，因此每个用例从一个地方导入。
 */

export { asMemberId, ForumError } from '@veren/forum-domain'
export { DEFAULT_CONFIG } from '@veren/forum-config'
export type { ReportRecord } from '@veren/forum-domain'
export type { ConfigService } from '@veren/forum-config'
