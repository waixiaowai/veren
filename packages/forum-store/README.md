# @veren/forum-store

Every table the forum's data dictionary names, declared once as `@veren/orm` entities.

## When To Use It

Depend on this package when a forum module needs its table shapes or a `DataSource` to run against, instead of writing SQL or repeating column definitions. It also owns the wiring that puts the forum's tables and `@veren/auth-core`'s tables on **one** `DataSource`, so a single database serves both login and content.

Do **not** depend on it from outside the forum: consumers use `@veren/forum`.

## What It Contains

| Module | Tables |
| --- | --- |
| `identity.ts` | `members` (community profile), `roles`, `permissions`, `role_permissions`, `member_roles` |
| `content.ts` | `categories`, `topics`, `articles`, `comments`, `votes`, `vote_options`, `vote_records`, `attachments`, `attachment_downloads` |
| `records.ts` | `likes`, `favorites`, `follows`, `feeds`, `check_ins`, `tasks`, `task_progress`, `task_logs`, `badges`, `member_badges`, `levels`, `score_logs`, `exp_logs`, `messages`, `reports`, `forbidden_words`, `operate_logs`, `email_logs` |
| `site.ts` | `sys_configs`, `dict_types`, `dicts`, `links`, `migrations` |
| `index.ts` | `FORUM_ENTITIES` (to hand to `DataSource`) and `FORUM_TABLES` |

## Why These Tables Look This Way

- **Credentials are not here.** `user`, `account`, `session` and `verification` belong to `@veren/auth-core` (`createAuthEntities`); `members` is the forum's profile *about* an auth-core user, keyed `u_<authUserId>`.
- **Timestamps are millisecond integers**, never a database `datetime`, so every module compares them the same way.
- **State columns are small integers with fixed codes** (`0` published / `1` deleted / `2` pending review), because the design's state machines and the operator's existing queries both read those numbers.
- **Idempotency lives in unique constraints**, not in application code: one like, favorite or follow per pair; task progress per member-period-task; completion records per member-period-task-ordinal; one purchase per member-attachment.
- **Comments are polymorphic on purpose** (`entity_type` + `entity_id`), because a second near-identical comment table would be two sources of truth.

## Development

```bash
pnpm --filter @veren/forum-store test
pnpm --filter @veren/forum-store typecheck
pnpm --filter @veren/forum-store build
```

Source files carry bilingual (Chinese/English) JSDoc.
