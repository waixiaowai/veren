/**
 * Re-exports what the publish tests need, so each spec imports from one place.
 * 再导出发布测试需要的内容，因此每个用例从一个地方导入。
 */

export { asCategoryId, asMemberId, asTopicId, ForumError } from '@veren/forum-domain'
export { DEFAULT_CONFIG } from '@veren/forum-config'
export type { ConfigService } from '@veren/forum-config'
