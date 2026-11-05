/**
 * Re-exports what the discuss tests need, so each spec imports from one place.
 * 再导出讨论测试需要的内容，因此每个用例从一个地方导入。
 */

export {
  asCommentId, asMemberId, asTopicId, asVoteId, ForumError,
} from '@veren/forum-domain'
