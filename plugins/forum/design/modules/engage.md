---
title: 互动
description: 点赞、收藏、关注、签到与成员信息流。
sidebar:
  order: 7
lastUpdated: 2026-11-05
---

## 1. Responsibility

engage 负责成员与内容之间的轻量关系：谁赞过、谁收藏了、谁关注谁、今天是否签到，以及关注者的信息流；它不承载内容事实，也不计算奖励。**外围域：** 属于体验增强，移除后浏览与发布仍可用。

与相邻模块的分界：publish 与 discuss 只暴露被互动对象的编号与状态；notify 消费互动事件生成提醒；growth 消费同一事件累计任务。

## 2. Features

| 能力 | 业务规则 |
| --- | --- |
| 点赞 | 以「成员 + 实体类型 + 实体」唯一；点赞成功时被赞对象点赞数加一，取消时减一；重复点赞视为已赞 |
| 收藏 | 同样以唯一键去重；收藏成功时对象收藏数语义由列表查询推导，取消后不可再出现在收藏列表 |
| 关注 | 关注关系带状态：单向关注与互相关注；关注时关注者关注数加一、被关注者粉丝数加一；取关对称回退 |
| 关系状态 | 以「A 关注 B」的记录为主，互为关注时双方记录标记为互关；查询「我是否关注他」只看单向记录 |
| 签到 | 每人一条记录；记录最后签到日与连续天数；同日重复签到拒绝；连续签到以昨日是否签到推导 |
| 签到榜单 | 返回当日签到者与成员摘要，按签到先后排序 |
| 信息流 | 被关注者发布话题时，为其粉丝写入一条信息流；取消关注不回溯清理历史，内容删除时清理 |
| 计数维护 | 成员的话题数、评论数、关注数、粉丝数与内容的点赞数、评论数、浏览数均以增量表达式维护 |

## 3. Contract

```ts
type EntityKind = "topic" | "article" | "comment";

interface ReactionInput {
  actorId: MemberId;
  entityType: EntityKind;
  entityId: string;
}

interface FollowInput {
  actorId: MemberId;
  targetId: MemberId;
}

interface CheckInResult {
  dayName: number;                 // yyyyMMdd
  consecutiveDays: number;
  alreadyCheckedIn: boolean;
}

abstract class Engagement {
  abstract like(input: ReactionInput): Promise<void>;
  abstract unlike(input: ReactionInput): Promise<void>;
  abstract favorite(input: ReactionInput): Promise<void>;
  abstract unfavorite(input: ReactionInput): Promise<void>;
  abstract follow(input: FollowInput): Promise<void>;
  abstract unfollow(input: FollowInput): Promise<void>;
  abstract checkIn(memberId: MemberId): Promise<CheckInResult>;
}
```

错误约定：对象不存在或已删除返回领域错误；不能关注自己返回领域错误；同日重复签到返回「今日已签到」；重复点赞、重复收藏、重复关注均按成功处理，不报错。

## 4. Flow

以下伪代码说明一次点赞与一次签到的事务边界与幂等位置。

```ts
async function like(e: Engagement, input: ReactionInput): Promise<void> {
  assertWritable(principalOf(input.actorId));
  const entityId = decodeId(input.entityId);
  const target = await resolve(input.entityType, entityId);
  if (!target || target.status !== "active") throw domainError("TARGET_NOT_FOUND");

  const changed = await tx(async (scope) => {
    const inserted = await scope.likes.insertIgnore(input.actorId, input.entityType, entityId);
    if (!inserted) return false;                       // 幂等：已赞直接成功返回
    await scope.counters.incrLike(input.entityType, entityId);
    return true;
  });
  if (changed) await events.emit("content.liked", { ...input, entityId });
}

async function checkIn(e: Engagement, memberId: MemberId): Promise<CheckInResult> {
  assertWritable(principalOf(memberId));
  return tx(async (scope) => {
    const row = await scope.checkIns.takeForUpdate(memberId);   // 行锁避免并发双签
    const today = dayNameOf(now());
    if (row && row.latestDayName === today) throw domainError("ALREADY_CHECKED_IN");
    const consecutive = row && row.latestDayName === yesterdayName() ? row.consecutiveDays + 1 : 1;
    await scope.checkIns.upsert(memberId, { latestDayName: today, consecutiveDays: consecutive });
    return { dayName: today, consecutiveDays: consecutive, alreadyCheckedIn: false };
  });
}
```

失败分支：目标被删除时拒绝；自己关注自己拒绝；并发点赞由唯一键让其中一次成为无操作；并发签到由行锁串行化，第二次得到已签到。

## 5. Key Decisions

1. **关系统一靠唯一键去重**：不在应用层「先查后写」。违反后果是并发重复计数。
2. **计数与关系同事务**：关系写入与计数增减一起提交。违反后果是计数漂移。
3. **重复动作按成功处理**：点赞、收藏、关注重复提交不报错，保证前端可安全重试。
4. **签到用行锁串行化**：同一成员的签到必须排队。违反后果是一天两签。
5. **信息流是投影**：可重建，取消关注不回溯。违反后果是把投影当权威数据，越清理越乱。

## 6. Acceptance

| 编号 | 前置 | 操作 | 预期 |
| --- | --- | --- | --- |
| EG-1 | 已登录，话题正常 | 点赞该话题 | 点赞记录写入，点赞数加一，作者收到通知，任务事件触发 |
| EG-2 | 已点过赞 | 再次点赞 | 返回成功，点赞数不变 |
| EG-3 | 已点赞 | 取消点赞 | 记录移除，点赞数减一 |
| EG-4 | 成员 A | 关注 B | A 关注数加一，B 粉丝数加一；B 发布话题时 A 的信息流出现该话题 |
| EG-5 | A 已关注 B | 取消关注 | 双方计数回退；历史信息流不要求清理 |
| EG-6 | 今日未签到 | 签到 | 连续天数按昨日结果递增；签到事件触发任务 |
| EG-7 | 今日已签到 | 再次签到 | 拒绝并提示已签到，连续天数不变 |
| EG-8 | 成员 | 关注自己 | 拒绝，关系与计数不变 |
