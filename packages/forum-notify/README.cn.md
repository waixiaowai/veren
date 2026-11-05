# @veren/forum-notify

把发生的事变成成员能读到的东西——并且在失败时悄无声息。

## 什么时候用它

当已经发生的事情需要触达成员时依赖本包：站内信、邮件，或两者兼有，取决于运营者对这种通知开了哪些渠道。

**不要**用它判定事件是否该发生。通知拥有受众、渠道与投递记录；业务模块拥有事件。

## 它包含什么

| 模块 | 内容 |
| --- | --- |
| `send.ts` | `sendNotice`——渠道选择、节流、失败隔离 |
| `links.ts` | `detailPathOf`——由消息类型推导详情链接，只推导一处 |
| `inbox.ts` | `unreadCount`、`messagePage`、`markAllRead` |
| `ports.ts` | `NotifyStore`、`MailTransport`、`ThrottleStore` |

## 它强制执行的规范

- **失败永远到不了调用方。** `sendNotice` 不重抛：站内信写入与投递日志写入各自在自己的守卫里，邮件失败只产生一条
  失败日志行。
- **邮件服务坏掉不能让你失去一条评论。** 站内信先写且独立完成；消息表故障仍能让邮件发出去。
- **节流按地址而不是按成员。** 共用一个邮箱的两个账号只会收到一封邮件，而不是两封。
- **两个渠道都关时零副作用**——不产生空消息、不发送邮件、不写日志行。
- **详情链接由类型推导**，因此改一条路由是改一处，而不是在每一处会发出通知的模块里搜索。
- **缺失邮箱是静默的**，不是失败：不写日志行，不制造噪音。

## 开发

```bash
pnpm --filter @veren/forum-notify test
pnpm --filter @veren/forum-notify typecheck
pnpm --filter @veren/forum-notify build
```

源码的 JSDoc 一律双语（中/英）。
