# @veren/forum-publish

把一次提交变成有归属、有节点、有标签、有准入结论的内容。

## 什么时候用它

当成员发布或编辑话题、动态、问答、文章，以及管理员审核通过、驳回、置顶、推荐或删除它们时，依赖本包。

**不要**用它判定内容是否合规。那是 `@veren/forum-trust`，本包唯一的准入逻辑就是调用它的治理门。本包也不发通知、不发奖励：它在事务提交之后发出事件。

## 它包含什么

| 模块 | 内容 |
| --- | --- |
| `create.ts` | `PublishService.publishTopic`——先把一切校验做完、取到准入判定，然后一次性写入 |
| `lifecycle.ts` | `editTopic`、`removeTopic`、`approveTopic`、`rejectTopic`、`setTopicSticky`、`setTopicRecommend`、`approveArticle`、`removeArticle` |
| `tags.ts` | 标题、标签、投票草稿与悬赏的校验，以及标签归一化 |
| `ports.ts` | `PublishStore`——事务接缝 |

## 它强制执行的规范

- **每个检查都在第一次写入之前。** 拒绝什么都不留下：不留话题、不动计数、不扣积分。
- **准入判定发生在事务之前。** 待审核内容是**生来**待审核；绝不会先发布再隐藏。
- **悬赏与内容同事务托管。** 问答不可能带着作者没付过的悬赏，付不起的悬赏直接拒绝整笔发布。
- **节点必须接受该类型。** 讨论落不进只收问答的节点，问答也落不进讨论节点。
- **作者永远不能编辑待审核内容。** 那是把内容偷运过审核最明显的路径，因此状态机直接拒绝。
- **删除只退该退的。** 未采纳的问答退回悬赏，已采纳的不退——答案已经挣到了它。
- **审核通过是幂等的。** 对已发布话题再点通过是无操作，因此双击不会让成员的发帖数虚增。

## 开发

```bash
pnpm --filter @veren/forum-publish test
pnpm --filter @veren/forum-publish typecheck
pnpm --filter @veren/forum-publish build
```

源码的 JSDoc 一律双语（中/英）。
