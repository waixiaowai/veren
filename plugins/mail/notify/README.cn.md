# @veren/mail-notify

任务完成时自动通知。一个事件自行触发种子工作流 `station-notice`：

- **任务完成** —— `task-center/completed`，任务落到 `done` 之后广播。通知写明
  哪条任务，并带上完成摘要与产出物引用。它发给 `recipients` 指定的收件人（默认
  是种子的站长 `host`），走 `workflow` 指定的工作流。

## 本插件刻意不做的事

它不发"会话结束"通知。两版设计都不对：

- 挂 `session/disposed`：进程退出会把投递从中间砍断，留下一条有 run、无 job、
  永远 pending 的执行链——看起来像发了，其实没有。
- 改挂 `session/flush`：能投出去，但 flush 在每个落盘检查点都触发，于是每个
  会话、每场子会话结束都发一条"某某会话已结束"。只有状态、没有内容，一天之内
  就变成噪音。

一次收束真正该对读者说的是*这轮做成了什么、怎么走的、还差什么*。事件不知道这些，
只有模型知道。所以收束汇报归 `mail-notifications` skill 管：它指导模型在会话结束
时调用一次 `mail_send`，发出一段有实质内容的汇报。

## 投递纪律

- 邮件服务缺席不是错误：插件照常加载、保持静默。
- 收件人列表为空则不发送。
- 触发失败只记一行日志并返回；通知绝不让触发它的事实变成失败。
- 每条通知都带确定的 `transactionId`（`mail-notify:task:<id>`），重复投递会被
  邮件服务拒绝，而不是到两次。

*受理不等于投递。* `trigger` 返回 `PROCESSED` 只说明执行链已创建；实际发出去了
什么，要看邮件活动视图。

## 配置

| 字段 | 默认值 | 含义 |
| --- | --- | --- |
| `notifyOnTaskComplete` | `true` | 任务落到 `done` 时发通知 |
| `workflow` | `station-notice` | 要触发的工作流触发标识 |
| `recipients` | `['host']` | 通知的收件人标识 |

英文版见 `README.md`。
