---
title: 成长
description: 任务进度、积分经验、等级与徽章的发放与去重。
sidebar:
  order: 6
lastUpdated: 2026-11-05
---

## 1. Responsibility

growth 负责把「成员做过什么」转换成可累计的任务进度，并在达成时发放积分、经验与徽章，再据此维护等级；它只消费事件与配置，不改写业务内容。**外围域：** 位于主链的事件之后，移除后站点仍可完整使用，但留存与激励反馈会消失。

与相邻模块的分界：publish 与 discuss 只发事件，不计算奖励；notify 负责把升级与授予告知成员；console 只读任务与流水。

## 2. Features

| 能力 | 业务规则 |
| --- | --- |
| 任务配置 | 事件类型、分组（新手 / 每日 / 成就）、周期（一次性 / 日 / 周 / 月 / 年）、达成所需事件次数、周期内最多完成次数、奖励（积分、经验、徽章）、生效时间窗、按钮文案与跳转 |
| 周期键 | 一次性为 0；日为 `yyyyMMdd`；周为 ISO 年周 `yyyyWW`；月为 `yyyyMM`；年为 `yyyy` |
| 进度累计 | 以「成员 + 周期键 + 任务」唯一确定一条进度；每次命中事件累加一次；达到阈值即完成一次并把余量归零 |
| 完成记录 | 每次完成写一条记录，含周期内第几次完成（唯一键保证不重复发奖） |
| 发奖 | 同一笔完成记录发放积分、经验与徽章；经验与积分各自写流水，来源类型统一为任务、来源编号为完成记录编号 |
| 等级 | 等级由累计经验与等级配置推导；达到更高等级的累计经验门槛即升级，并触发升级事件 |
| 十级任务 | 首次跨过十级时额外触发一次「等级达到十级」事件 |
| 徽章 | 同一成员同一徽章只授予一次；授予记录带来源，可追溯由哪次完成触达 |
| 流水幂等 | 经验流水以「来源类型 + 来源编号」去重；完成记录的三个唯一键共同保证同一周期同一顺位只发一次 |

## 3. Contract

```ts
interface TaskConfig {
  id: number;
  groupName: "newbie" | "daily" | "achievement";
  eventType: string;                       // 见事件类型表
  title: string;
  description: string;
  score: number;
  exp: number;
  badgeId: number;                         // 0 表示不授予
  period: "lifetime" | "daily" | "weekly" | "monthly" | "yearly";
  eventCount: number;                      // 多少次事件算完成一次
  maxFinishCount: number;                  // 周期内最多完成次数
  startTime: number;                       // 0 表示立即
  endTime: number;                         // 0 表示不结束
  status: "active" | "disabled";
}

interface ProgressView {
  taskId: number;
  periodKey: number;
  eventCount: number;                      // 当前累计、尚未兑换成完成
  finishCount: number;
  maxFinishCount: number;
  completed: boolean;
  actionUrl: string;
}

abstract class GrowthEngine {
  abstract handleEvent(memberId: MemberId, eventType: string, at: number): Promise<void>;
  abstract grant(reward: RewardGrant): Promise<void>;
  abstract progressOf(memberId: MemberId, now: number): Promise<ProgressView[]>;
}
```

错误约定：单条任务配置非法（周期内完成次数为 0、事件次数为 0、时间窗倒置）在写入时拒绝；事件处理失败整体回滚该任务的进度与发奖，不影响其他任务与业务内容。

## 4. Flow

以下伪代码说明事件如何变成进度、完成记录与奖励，以及重复事件的去重位置。

```ts
async function handleEvent(memberId: MemberId, eventType: string, at: number): Promise<void> {
  if (!memberId || !eventType) return;
  const configs = await taskConfigs.findByEventType(eventType);
  if (configs.length === 0) return;

  for (const cfg of configs) {
    if (!isActive(cfg, at)) continue;
    try {
      await tx(async (scope) => {
        const key = periodKeyOf(cfg.period, at);
        const progress = await scope.progress.takeOrCreate(memberId, key, cfg.id);
        if (progress.finishCount >= cfg.maxFinishCount) return;

        progress.eventCount += 1;
        if (progress.eventCount < cfg.eventCount) {
          await scope.progress.save(progress);
          return;
        }

        progress.eventCount = 0;
        progress.finishCount += 1;
        await scope.progress.save(progress);

        const record = await scope.taskLogs.insert({
          memberId, periodKey: key, taskId: cfg.id, finishNo: progress.finishCount,
          score: cfg.score, exp: cfg.exp, badgeId: cfg.badgeId,
        });                                   // 唯一键冲突视为已完成，跳过发奖
        await grantInTx(scope, record);
      });
    } catch (error) {
      if (isDuplicateKey(error)) continue;    // 幂等：重复事件不重复发奖
      log.error("task progress failed", { memberId, eventType, taskId: cfg.id, error });
    }
  }
}

async function grantInTx(scope: TxScope, record: TaskLog): Promise<void> {
  if (record.score !== 0) await scope.scores.add(record.memberId, record.score, "task", record.id);
  if (record.exp !== 0) {
    await scope.exps.addOnce(record.memberId, record.exp, "task", record.id); // 来源唯一
    const level = await levelFor(scope, record.memberId);
    if (level.changed) await scope.members.setLevel(record.memberId, level.value); // 升级事件提交后发出
  }
  if (record.badgeId > 0) await scope.badges.giveOnce(record.memberId, record.badgeId, "task", record.id);
}
```

失败分支：任务未生效或已过期直接跳过；达到周期上限跳过；重复事件因唯一键冲突被吞掉并继续后续任务；发奖中途失败则整笔事务回滚，进度也不推进，保证「进度与奖励同生共死」。

恢复：完成记录是发奖的唯一凭据，可按记录重放发奖；等级可随时由经验与配置重算，属于派生值。

## 5. Key Decisions

1. **进度与奖励同事务**：不允许「完成记录已写、奖励未发」。违反后果是不可对账的悬空记录。
2. **幂等靠唯一键**：进度三元组与完成记录四元组唯一。违反后果是并发下重复发奖。
3. **等级是派生值**：由经验与配置计算，不独立累加。违反后果是调整等级配置后成员等级无法回溯。
4. **徽章只授一次**：成员与徽章唯一。违反后果是徽章列表重复。
5. **事件失败不回滚内容**：任务失败只记日志。违反后果是发奖故障阻断发帖。

## 6. Acceptance

| 编号 | 前置 | 操作 | 预期 |
| --- | --- | --- | --- |
| GR-1 | 每日任务「发帖 1 次」，今日未完成 | 发布一条话题 | 进度达到阈值，写完成记录，发放积分经验，可重复读到的进度为已完成 |
| GR-2 | 同上，今日已完成且达到上限 | 再发一条话题 | 进度不增加，不重复发奖 |
| GR-3 | 同一事件被重复投递 | 连续处理两次 | 只产生一条完成记录，只发一次奖励 |
| GR-4 | 任务带徽章 | 首次完成 | 徽章授予一次；再次完成不再授予 |
| GR-5 | 成员经验跨过下一等级门槛 | 完成一次带经验的任务 | 等级提升，升级事件触发，运营台可查经验流水 |
| GR-6 | 任务配置时间窗未到 | 触发对应事件 | 不累计、不发奖 |
