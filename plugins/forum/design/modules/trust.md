---
title: 治理
description: 频控、违禁词、审核判定、举报处置与成员处置。
sidebar:
  order: 4
lastUpdated: 2026-11-05
---

## 1. Responsibility

trust 负责在内容进入公开面之前给出「通过 / 待审核 / 拒绝」的判定，并在内容进入公开面之后承接举报与成员处置；它不写内容正文，也不定义奖励。**核心域。**

与相邻模块的分界：publish 与 discuss 只调用判定并执行结果；审核状态字段由内容模块持有，trust 只驱动状态变更；成员禁言字段由 account 持有，trust 只发起处置并记录理由。

## 2. Features

| 能力 | 业务规则 | 协作对象 |
| --- | --- | --- |
| 邮箱门槛 | 三个内容类型各自可开启「必须验证邮箱」；未验证直接拒绝 | account、config |
| 发帖验证码 | 仅讨论帖可要求验证码；按请求声明的协议版本校验 | account、config |
| 违禁词 | 支持普通词与正则两类；匹配标题与正文；命中即进入待审核 | config |
| 用户频控 | 对话题、文章、评论分别配置「时间窗 + 次数上限」；超限时按配置选择「转审核」或「直接拒绝」 | config |
| IP 频控 | 同样按类型配置；一律直接拒绝，不产生待审核内容 | config |
| 待审核队列 | 命中审核的内容以「待审核」状态落库，运营台可查询、通过与驳回 | publish、console |
| 举报提交 | 成员对话题、文章或评论提交举报，记录对象、理由与提交人 | — |
| 举报处置 | 运营台按「受理」或「驳回」处理，记录处理人与处理时间 | console |
| 成员处置 | 可禁言指定天数或永久禁言，必须填写理由并写审计；可解除禁言 | account、console |
| 审计留痕 | 删除内容、禁言与解除禁言均写入操作日志 | console |

## 3. Contract

```ts
type ContentKind = "topic" | "article" | "comment";

interface PublishContext {
  actorId: MemberId;
  contentKind: ContentKind;
  title?: string;
  content: string;
  captcha?: CaptchaProof;
  requestMeta: RequestMeta;
}

type Admission =
  | { decision: "pass" }
  | { decision: "review"; reason: string }
  | { decision: "reject"; reason: string; code: number };

interface ReportInput {
  actorId: MemberId;
  dataType: ContentKind;
  dataId: string;                          // 对外编号
  reason: string;
}

interface ForbidInput {
  operatorId: MemberId;
  memberId: string;
  days: number;                            // 0 表示永久
  reason: string;
}

abstract class ModerationGate {
  abstract evaluatePublish(ctx: PublishContext): Promise<Admission>;
  abstract submitReport(input: ReportInput): Promise<void>;
  abstract auditReport(operatorId: MemberId, reportId: number, verdict: "confirmed" | "rejected"): Promise<void>;
  abstract forbidMember(input: ForbidInput): Promise<void>;
}
```

错误约定：拒绝类判定返回固定码（验证码 1000、邮箱未验证 1004、禁言 1001、观察期 1003）；审核与举报的领域校验失败使用通用码加本地化文案。

## 4. Flow

以下伪代码说明一次发布准入的判定顺序、短路条件与失败处理；顺序不可交换，否则会向未验证主体泄露频控阈值。

```ts
async function evaluatePublish(g: ModerationGate, ctx: PublishContext): Promise<Admission> {
  const cfg = await config.snapshot();                 // 同一请求内只读一次快照

  if (cfg.emailVerifiedRequired[ctx.contentKind] && !actor(ctx.actorId).emailVerified) {
    return reject(1004);
  }
  if (ctx.contentKind === "topic" && cfg.topicCaptcha && !verifyCaptcha(ctx.captcha)) {
    return reject(1000);
  }
  if (cfg.globalReview[ctx.contentKind]) {
    return { decision: "review", reason: "GLOBAL_REVIEW" };
  }
  const hits = forbiddenWords.match(ctx.title, ctx.content);   // 普通词与正则
  if (hits.length > 0) return { decision: "review", reason: "FORBIDDEN_WORD" };

  if (cfg.userRate.enabled && exceeded("member", ctx.actorId, ctx.contentKind)) {
    return cfg.userRate.action === "review"
      ? { decision: "review", reason: "RATE_LIMIT" }
      : rejectBusiness("操作过于频繁，请稍后再试");       // 领域拒绝使用通用码 -1
  }
  if (cfg.ipRate.enabled && exceeded("ip", ctx.requestMeta.ip, ctx.contentKind)) {
    return rejectBusiness("操作过于频繁，请稍后再试");    // IP 超限不产生待审核
  }
  return { decision: "pass" };
}

async function forbidMember(g: ModerationGate, input: ForbidInput): Promise<void> {
  assertPermission(input.operatorId, "dashboard.user.forbidden");
  if (input.days !== 0) assertPermission(input.operatorId, "dashboard.user.forbiddenForever");
  if (!input.reason.trim()) throw domainError("REASON_REQUIRED");
  await tx(async (scope) => {
    await scope.members.setForbiddenUntil(input.memberId, untilOf(input.days));
    await scope.audit.write(input.operatorId, "forbidden", "member", input.memberId, input.reason);
  });                                                  // 处置与审计同事务
}
```

失败分支：配置缺失时按默认值（关闭、空词表）处理，不 panic；频控统计以「窗口内已发布数量」为准，事务内查询避免判定与落库之间被并发穿透；审核通过时由内容模块补计数量，trust 不直接改计数。

幂等与恢复：同一内容重复判定结果一致（只读配置与计数）；重复举报不合并、按提交次数记录，处置以最新一条为准；重复禁言覆盖结束时间而非叠加，重复解除不报错。

## 5. Key Decisions

1. **先判定后落库，判定不通过零写入**：拒绝类判定不产生任何行。违反后果是内容泄露与审核队列污染。
2. **审核是状态，不是事后过滤**：待审核内容从写入起就不进入列表、索引与计数。违反后果是「先公开后隐藏」的窗口期。
3. **IP 频控只拒绝**：IP 无法举证与申诉，落待审核会让队列被误伤内容填满。违反后果是运营成本失控。
4. **评论没有审核队列，因此只拒绝**：不给评论制造无人处理的待审核状态。违反后果是孤儿内容永久不可见且无入口。
5. **举报只驱动人工处置**：举报本身不改变内容状态，处置必须由管理员显式执行。违反后果是恶意举报即可下架内容。
6. **处置必须留痕且与状态同事务**：禁言与审计一起提交。违反后果是无法追责的封禁。

## 6. Acceptance

| 编号 | 前置 | 操作 | 预期 |
| --- | --- | --- | --- |
| TR-1 | 开启「发帖需验证邮箱」，成员未验证 | 发布讨论帖 | 返回 1004，不写库 |
| TR-2 | 开启发帖验证码 | 提交错误验证码 | 返回 1000，不写库 |
| TR-3 | 开启全局审核 | 发布讨论帖 | 落库为待审核，列表与索引不可见 |
| TR-4 | 标题命中违禁词 | 发布讨论帖 | 落库为待审核，日志记录命中词 |
| TR-5 | 用户频控设为「转审核」且已超限 | 再次发布 | 落库为待审核，不返回错误 |
| TR-6 | IP 频控已超限 | 发布评论 | 直接拒绝，不产生待审核评论 |
| TR-7 | 两条待审核内容 | 管理员分别通过与驳回 | 通过项进入公开面并补计；驳回项保持不可见 |
| TR-8 | 已登录成员 | 举报一条评论并填写理由 | 举报单进入待处理，内容状态不变 |
| TR-9 | 举报单待处理 | 管理员受理 | 状态变为已受理，记录处理人与时间；内容仍需另行处置 |
| TR-10 | 管理员 | 永久禁言某成员并填写理由 | 该成员写入返回 1001；审计日志出现一条处置记录 |
| TR-11 | 已被禁言 | 管理员解除禁言 | 成员恢复写入；再次解除不报错 |
