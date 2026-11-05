# @veren/forum-store

论坛数据字典点名的每张表，只在这里声明一次，作为 `@veren/orm` 实体。

## 什么时候用它

当论坛的某个模块需要自己的表形状或一个可运行的 `DataSource`，而不想写 SQL 或重复列定义时依赖本包。它还拥有把论坛表与 `@veren/auth-core` 的表放进**同一个** `DataSource` 的接线，因此一个数据库同时服务登录与内容。

**不要**从论坛之外依赖它：外部使用者用 `@veren/forum`。

## 它包含什么

| 模块 | 表 |
| --- | --- |
| `identity.ts` | `members`（社区资料）、`roles`、`permissions`、`role_permissions`、`member_roles` |
| `content.ts` | `categories`、`topics`、`articles`、`comments`、`votes`、`vote_options`、`vote_records`、`attachments`、`attachment_downloads` |
| `records.ts` | `likes`、`favorites`、`follows`、`feeds`、`check_ins`、`tasks`、`task_progress`、`task_logs`、`badges`、`member_badges`、`levels`、`score_logs`、`exp_logs`、`messages`、`reports`、`forbidden_words`、`operate_logs`、`email_logs` |
| `site.ts` | `sys_configs`、`dict_types`、`dicts`、`links`、`migrations` |
| `index.ts` | `FORUM_ENTITIES`（交给 `DataSource`）与 `FORUM_TABLES` |

## 这些表为什么长这样

- **凭据不在这里。** `user`、`account`、`session` 与 `verification` 属于 `@veren/auth-core`（`createAuthEntities`）；`members` 是论坛**关于**某个 auth-core 用户的资料，键为 `u_<authUserId>`。
- **时间统一是毫秒整数**，绝不是数据库 `datetime`，因此每个模块用同一种方式比较时间。
- **状态列是固定数字码的小整数**（`0` 已发布 / `1` 已删除 / `2` 待审核），因为设计的状态机与运营者的既有查询都读这些数字。
- **幂等性住在唯一约束里**，不在应用代码里：每对一行点赞、收藏、关注；任务进度按成员-周期-任务；完成记录按成员-周期-任务-顺位；每次成员-附件一次购买。
- **评论刻意多态**（`entity_type` + `entity_id`），因为再建一张几乎相同的评论表就是两个事实来源。

## 开发

```bash
pnpm --filter @veren/forum-store test
pnpm --filter @veren/forum-store typecheck
pnpm --filter @veren/forum-store build
```

源码的 JSDoc 一律双语（中/英）。
