# @veren/forum-discuss

回复、采纳与投票——一切发生在既有内容之上的事。

## 什么时候用它

当成员回复话题、文章或另一条评论，当问答的题主采纳答案，或当有人投出讨论投票时，依赖本包。

**不要**用它改写内容或判定评论是否合规。正文属于 `@veren/forum-publish`，评论治理门属于 `@veren/forum-trust`——本包只调用它。

## 它包含什么

| 模块 | 内容 |
| --- | --- |
| `comments.ts` | `writeComment`（多级回复、计数维护）、`deleteComment` |
| `acceptance.ts` | `acceptAnswer`、`revokeAcceptance`、`forceQuestionVerdict` |
| `votes.ts` | `castVote` 及其单选/多选规则 |
| `ports.ts` | `DiscussStore`——三处事务接缝 |

## 它强制执行的规范

- **采纳是唯一结算入口。** 发布与编辑不能支付悬赏；只有 `acceptAnswer` 可以。
- **状态与流水同事务。** 「已解决却从未付钱」在结构上不可能。
- **重复采纳是幂等的。** 再次采纳同一答案返回成功且不支付任何东西。
- **取消采纳写反向流水**，因此取消后净值归零。用一个答案替换另一个时，先收回旧的发放再支付新的。
- **给自己付钱不是结算。** 题主采纳自己的答案时不写流水。
- **楼层最多嵌套十级。** 一级评论层级为 `1`，一条回复比它回答的评论低一层，而对已在第 `10` 层的评论的回复被拒绝并返回 `不支持更深层的回复`。层级与所在楼层由父级推导，绝不取自客户端，因此回复无法被挪到别的楼层。
- **只有第 1 层的回答可被采纳。** 回复永远不是一条问题的答案。
- **评论永不转审核。** 评论没有审核队列，因此治理门只能通过或拒绝。
- **重复投票返回「已投票」**，而不是错误，因此前端可以安全重试。

## 开发

```bash
pnpm --filter @veren/forum-discuss test
pnpm --filter @veren/forum-discuss typecheck
pnpm --filter @veren/forum-discuss build
```

源码的 JSDoc 一律双语（中/英）。
