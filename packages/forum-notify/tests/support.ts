/**
 * Re-exports what the notify tests need, so each spec imports from one place.
 * 再导出通知测试需要的内容，因此每个用例从一个地方导入。
 */

export { asMemberId } from '@veren/forum-domain'
export type { MessageType } from '@veren/forum-domain'
export { DEFAULT_CONFIG } from '@veren/forum-config'
export type { ConfigService } from '@veren/forum-config'
