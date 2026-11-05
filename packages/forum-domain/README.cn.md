# @veren/forum-domain

论坛的固定词汇与规则，供其余每个 `@veren/forum-*` 包共用。

## 什么时候用它

当你在实现论坛的某一模块（account、publish、discuss、trust、growth、engage、notify、discover、media、console、bootstrap），需要站点共用词汇时依赖本包：品牌化标识、错误码表、内容与问答与举报的状态机，以及模块之间交换的实体形状。

**不要**从论坛之外依赖它：外部使用者应使用 `@veren/forum`，它会再导出宿主需要的那一部分，并隐藏「哪个类型属于哪个模块」。

## 它包含什么

| 模块 | 内容 |
| --- | --- |
| `ids.ts` | 品牌化标识（`MemberId`、`TopicId`、`CommentId` …）与取值词汇：内容类型、实体种类、排序 |
| `errors.ts` | 完整错误表（`0`、`-1`、`1`、`2`、`1000`–`1004`）与 `ForumError`——所有操作统一的失败错误 |
| `states.ts` | 内容、问答、举报三张转移表以代码表达，外加派生过期的判定 |
| `entities.ts` | 按数据字典誊写的记录：成员、令牌、角色、节点、话题、文章、评论、投票、附件、站内信、举报、任务、徽章、等级与各类流水 |
| `index.ts` | 积分算术（`applyScoreDelta`）与周期键（`periodKeyOf`、`dayNameOf`） |

## 它强制执行的规范

- **错误码是数字，文案不是接口。** 客户端按 `error.code` 分支；`error.message` 已由服务端本地化，永不参与解析。
- **闭集不会漂移。** 每个枚举都是 `as const` 元组并由它派生成员类型，取值表与其类型不可能不一致。
- **非法转移返回规定好的码**，不新造：存在该边但执行者无权返回 `2`，边本身不存在返回带原因的 `-1`。
- **这里不碰 Cordis、不碰存储、不碰时钟。** 每条规则都是纯函数，因此不需要它们即可单测。

## 开发

```bash
pnpm --filter @veren/forum-domain test
pnpm --filter @veren/forum-domain typecheck
pnpm --filter @veren/forum-domain build
```

源码的 JSDoc 一律双语（中/英），模块头与每个导出符号都遵循这一约定。
