# @veren/forum-growth

行为进，进度与奖励出：把成员做过什么变成任务、积分、经验、等级与徽章的模块。

## 什么时候用它

当一个领域事件（发布话题、发表评论、点赞、签到、答案被采纳）必须推进它满足的任务、并发放这些任务给出的东西时，依赖本包。

**不要**用它改动内容。成长只消费事件与配置；它的唯一输入是成员编号与事件类型，唯一输出经 `GrowthStore`。

## 它包含什么

| 模块 | 内容 |
| --- | --- |
| `engine.ts` | `GrowthEngine.handleEvent`——推进某个事件对应的全部任务，并逐任务报告结果 |
| `levels.ts` | `levelFor`、`levelProgressOf`、`crossedMilestone`：等级由经验派生，永不就地累加 |
| `ports.ts` | `GrowthStore`（任务、进度、完成、等级）与各记录形状 |

## 它强制执行的规范

- **进度与奖励同生共死。** 存储在单次调用里提交进度推进、完成记录、积分、经验、徽章与新的等级——「完成记录已写、奖励未发」在结构上不可能发生。
- **幂等靠完成记录的唯一键**，不靠应用层检查。重放的事件报告 `duplicate` 且不发任何东西。
- **等级是派生值。** 改动门槛会让每位成员在下一次读取时重新得到等级；它从不就地累加。
- **先判周期上限再算奖励**，因此已达上限的任务连进度都不推进。
- **失败的任务从不抛出。** 事件已经发生，发奖失败不能撤销内容。它被报告为 `failed`，其余任务照常执行。

## 开发

```bash
pnpm --filter @veren/forum-growth test
pnpm --filter @veren/forum-growth typecheck
pnpm --filter @veren/forum-growth build
```

源码的 JSDoc 一律双语（中/英）。
