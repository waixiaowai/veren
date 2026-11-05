# @veren/forum-trust

站在写入与公开面之间的裁判，以及其后的各类人工处置。

## 什么时候用它

当内容必须**先通过准入才进入公开面**时依赖本包：回答通过 / 待审核 / 拒绝的治理门、违禁词匹配器、滑动窗口限流器、举报提交与判定，以及带审计记录的成员禁言。

**不要**用它改变内容状态。治理门只返回判定，由内容模块去执行。trust 从不改写正文，也从不定义奖励。

## 它包含什么

| 模块 | 内容 |
| --- | --- |
| `admission.ts` | `ModerationGate`：`evaluatePublish` 与 `evaluateComment`，返回 `pass` / `review` / `reject` |
| `forbidden-words.ts` | `compileWordList`（普通词与正则，坏模式只报告不抛出）与 `matchFields` |
| `rate-limit.ts` | `RateLimiter` 滑动窗口，以及按类型、按范围的规则形状 |
| `moderation.ts` | `submitReport`、`judgeReport`、`muteMember`、`unmuteMember`、`reportCounts` |

## 它强制执行的规范

- **检查顺序不可调换。** 邮箱门槛 → 验证码 → 全局审核 → 违禁词 → 成员限流 → IP 限流。先查频控会把阈值泄露给未验证成员。
- **IP 频控只会拒绝。** IP 无法举证与申诉，转成待审核会用误伤内容填满队列。
- **评论永不转审核。** 评论没有审核队列，因此拒绝就是拒绝——否则站点会造出没人能处置的内容。
- **举报永不移动内容。** 只有管理员处置内容；一条恶意举报不能下架内容。
- **禁言不可能没有痕迹。** 处置与审计记录由一次调用共同提交；永久禁言需要更强的权限码。

## 开发

```bash
pnpm --filter @veren/forum-trust test
pnpm --filter @veren/forum-trust typecheck
pnpm --filter @veren/forum-trust build
```

源码的 JSDoc 一律双语（中/英）。
