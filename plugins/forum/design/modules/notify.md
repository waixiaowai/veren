---
title: 通知
description: 站内信与邮件通知的生成、开关、节流与已读。
sidebar:
  order: 8
lastUpdated: 2026-11-05
---

## 1. Responsibility

notify 负责把已经发生的事件转换成成员可读的站内信，并按类型与节流规则决定是否补发一封邮件；它不判断事件该不该发生，也不参与内容状态。**外围域：** 通知失败不阻断任何主流程。

与相邻模块的分界：业务模块只提供事件与文案键；notify 负责受众、渠道与投递记录；运营台只读消息与邮件日志。

## 2. Features

| 能力 | 业务规则 |
| --- | --- |
| 消息类型 | 话题收到评论、评论收到回复、话题被点赞、话题被收藏、话题被推荐、话题被删除、文章收到评论、等级提升、获得徽章、回答被采纳（含悬赏金额） |
| 站内信 | 按类型可独立开关；关闭时不产生任何行 |
| 邮件通知 | 按类型可独立开关；仅当成员有已验证或已填写邮箱时发送；发送前做节流 |
| 邮件节流 | 同一邮箱在配置的间隔秒数内只投递一封通知邮件；间隔为 0 表示不节流 |
| 邮件模板 | 主题为「站点标题 - 通知标题」；正文缺省时用通知标题兜底；附带详情按钮，按消息类型路由到话题、文章、成员徽章或任务页 |
| 未读与已读 | 提供未读总数、按游标分页的消息列表；支持一键全部已读 |
| 投递记录 | 每封邮件写一条日志，记录收件人、主题、业务类型、成功或失败与失败原因 |
| 详情链接 | 由消息类型与扩展数据推导，不把链接写死在前端 |

## 3. Contract

```ts
type MessageType =
  | "topic.comment" | "comment.reply" | "topic.like" | "topic.favorite"
  | "topic.recommend" | "topic.delete" | "article.comment"
  | "level.up" | "badge.grant" | "qa.answer.accepted";

interface NotifyCommand {
  from: MemberId | null;              // 系统通知为 null
  to: MemberId;
  type: MessageType;
  title: string;
  content: string;
  quote: string;
  extra: Record<string, string | number>;
}

interface MessageView {
  id: number;
  type: MessageType;
  title: string;
  content: string;
  quote: string;
  status: "unread" | "read";
  createTime: number;
}

abstract class Notifier {
  abstract send(command: NotifyCommand): Promise<void>;
  abstract unreadCount(memberId: MemberId): Promise<number>;
  abstract page(memberId: MemberId, cursor?: number): Promise<{ items: MessageView[]; nextCursor: number; hasMore: boolean }>;
  abstract markAllRead(memberId: MemberId): Promise<void>;
}
```

错误约定：站内信写入失败只记录日志；邮件发送失败写失败日志且不影响站内信；类型不支持时丢弃并记录。

## 4. Flow

以下伪代码说明一次通知的渠道选择、节流与失败隔离。

```ts
async function send(n: Notifier, command: NotifyCommand): Promise<void> {
  const siteOn = await config.noticeEnabled(command.type, "site");
  const emailOn = await config.noticeEnabled(command.type, "email");
  if (!siteOn && !emailOn) return;

  let message: MessageRow | null = null;
  if (siteOn) {
    try {
      message = await messages.insert({ ...command, status: "unread", createTime: now() });
    } catch (error) {
      log.error("site notice failed", error);          // 不阻断调用方
    }
  }
  if (!emailOn) return;

  const member = await members.find(command.to);
  if (!member?.email) return;
  const key = member.email.toLowerCase();
  if (throttleSeconds > 0 && withinThrottle(key, throttleSeconds)) return;

  const subject = [siteTitle, command.title].filter(Boolean).join(" - ");
  try {
    await mail.sendTemplate({
      to: member.email,
      subject,
      title: command.title,
      content: command.content || command.title,
      quote: command.quote,
      action: { title: i18n("email.view_details"), url: detailUrlOf(command) },
    });
    markThrottle(key);
    await emailLogs.insert({ to: member.email, subject, type: command.type, status: "sent" });
  } catch (error) {
    await emailLogs.insert({ to: member.email, subject, type: command.type, status: "failed", error: String(error) });
  }
}
```

失败分支：两渠道都关闭时不产生任何副作用；站内信失败仍尝试邮件；邮件失败只写日志；节流命中直接跳过邮件但站内信照发；收件人不存在或邮箱为空跳过邮件。

## 5. Key Decisions

1. **渠道开关分类型**：不同事件的重要性不同，必须能逐类关闭。违反后果是成员被低价值邮件淹没。
2. **失败隔离**：通知失败不影响业务事务。违反后果是邮件服务抖动导致无法发帖。
3. **节流按邮箱而非按成员**：同一邮箱多账号时不重复轰炸。违反后果是收件箱被同一站点刷屏。
4. **详情链接由类型推导**：链接变化只改一处。违反后果是通知里的死链散落各处。

## 6. Acceptance

| 编号 | 前置 | 操作 | 预期 |
| --- | --- | --- | --- |
| NT-1 | 站内信开关开启 | 他人评论我的话题 | 产生一条未读站内信，未读数加一 |
| NT-2 | 站内信关闭、邮件开启 | 同上 | 不产生站内信，只发邮件并写投递日志 |
| NT-3 | 两渠道均关闭 | 同上 | 不产生任何记录 |
| NT-4 | 邮件间隔设为 60 秒 | 一分钟内连续两条同类通知 | 只投递第一封，第二封被节流 |
| NT-5 | 收件人无邮箱 | 触发通知 | 站内信正常，邮件跳过，无失败日志 |
| NT-6 | 邮件服务不可用 | 触发通知 | 站内信已写入；邮件日志记录失败与原因 |
| NT-7 | 有 5 条未读 | 一键全部已读 | 未读数归零，列表状态全部为已读 |
