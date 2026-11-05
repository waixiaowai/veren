# @veren/forum-engage

成员与内容之间的轻量关系：点赞、收藏、关注与签到。

## 什么时候用它

当成员对内容或另一位成员做出互动、当成员今日签到，或当新发布的内容需要触达其作者的粉丝时，依赖本包。

**不要**用它承载内容事实或奖励。互动不持有内容、不计算奖励；它把发生的变化告诉调用方，由调用方去通知与发奖。

## 它包含什么

| 模块 | 内容 |
| --- | --- |
| `reactions.ts` | `like`、`unlike`、`favorite`、`unfavorite`、`follow`、`unfollow`、`checkIn`、`fanOutToFollowers`，以及供面板用的 `checkedInToday` / `streakAlive` |
| `ports.ts` | `EngageStore` 与各结果形状 |

## 它强制执行的规范

- **重复动作成功且无效果。** 重复点赞、收藏、关注不是错误而是无操作，因此客户端超时后可以盲目重试。
- **关系与计数同事务提交**，因此计数永远不会与它背后的行漂移。
- **签到是唯一在重复时失败的动作**，因为「今日已签到」是成员需要的信息。
- **连续天数由昨天的记录派生**，不用自带的存储计数器，因此漏签的成员从 1 重新开始，无需任何夜间任务。
- **关注自己被拒绝。** 否则一键就能虚增粉丝数。
- **信息流是投影。** 分发失败被吞掉：陈旧的时间线绝不能代价是作者失去话题。

## 开发

```bash
pnpm --filter @veren/forum-engage test
pnpm --filter @veren/forum-engage typecheck
pnpm --filter @veren/forum-engage build
```

源码的 JSDoc 一律双语（中/英）。
