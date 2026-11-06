/**
 * The forum's persistence layer: every table data.md names, declared once as
 * `@veren/orm` entities.
 *
 * One `EntitySchema` per table, grouped by the module that owns the data, so a
 * module's storage shape sits next to the module that reads it. Identity tables
 * for credentials are **not** here — `@veren/auth-core` registers `user`,
 * `account`, `session` and `verification` on the same `DataSource`, which is what
 * lets one database serve both the forum and the site's login.
 *
 * 论坛的持久化层：data.md 点名的每张表，只在这里声明一次，作为 `@veren/orm` 实体。
 *
 * 每张表一个 `EntitySchema`，按拥有该数据的模块分组，因此模块的存储形状与读取它的模块相邻。凭据相关的
 * 身份表**不在这里**——`@veren/auth-core` 把 `user`、`account`、`session` 与 `verification` 注册进
 * 同一个 `DataSource`，正是一个数据库同时服务论坛与站点登录的原因。
 *
 * @module @veren/forum-store
 */

export * from './columns.ts'
export * from './identity.ts'
export * from './content.ts'
export * from './votes-attachments.ts'
export * from './interaction-records.ts'
export * from './growth-records.ts'
export * from './audit-records.ts'
export * from './site.ts'

import { ArticleSchema, CategorySchema, CommentSchema, TagSchema, TopicSchema, TopicTagSchema } from './content.ts'
import { AttachmentDownloadSchema, AttachmentSchema, VoteOptionSchema, VoteRecordSchema, VoteSchema } from './votes-attachments.ts'
import { MemberRoleSchema, MemberSchema, PermissionSchema, RolePermissionSchema, RoleSchema } from './identity.ts'
import {
  BadgeSchema, LevelSchema, MemberBadgeSchema, ScoreLogSchema, TaskLogSchema, TaskProgressSchema,
  TaskSchema,
} from './growth-records.ts'
import { CheckInSchema, FavoriteSchema, FeedSchema, FollowSchema, LikeSchema } from './interaction-records.ts'
import {
  EmailLogSchema, ExpLogSchema, ForbiddenWordSchema, MessageSchema, OperateLogSchema, ReportSchema,
} from './audit-records.ts'
import { DictSchema, DictTypeSchema, LinkSchema, MigrationSchema, SearchDocumentSchema, SysConfigSchema } from './site.ts'

/**
 * Every forum entity, ready to hand to `DataSource`'s `entities` option
 * alongside `createAuthEntities` from auth-core.
 *
 * The order mirrors the data dictionary: identity and access, content,
 * engagement and growth, notification and governance, then site configuration.
 * 全部论坛实体，可与 auth-core 的 `createAuthEntities` 一起交给 `DataSource` 的 `entities` 选项。
 * 顺序与数据字典一致：身份与权限、内容、互动与成长、通知与治理，最后是站点配置。
 */
export const FORUM_ENTITIES = [
  // 身份与权限 / Identity and access
  MemberSchema, RoleSchema, PermissionSchema, RolePermissionSchema, MemberRoleSchema,
  // 内容 / Content
  CategorySchema, TopicSchema, ArticleSchema, CommentSchema, VoteSchema, VoteOptionSchema,
  VoteRecordSchema, AttachmentSchema, AttachmentDownloadSchema, TagSchema, TopicTagSchema,
  // 互动 / Engagement
  LikeSchema, FavoriteSchema, FollowSchema, FeedSchema, CheckInSchema,
  // 成长 / Growth
  TaskSchema, TaskProgressSchema, TaskLogSchema, BadgeSchema, MemberBadgeSchema, LevelSchema,
  ScoreLogSchema, ExpLogSchema,
  // 通知与治理 / Notification and governance
  MessageSchema, ReportSchema, ForbiddenWordSchema, OperateLogSchema, EmailLogSchema,
  // 站点配置 / Site configuration
  SysConfigSchema, DictTypeSchema, DictSchema, LinkSchema, MigrationSchema, SearchDocumentSchema,
] as const

/** The physical table names the forum owns, for diagnostics and migrations. 论坛拥有的物理表名，供诊断与迁移使用。 */
export const FORUM_TABLES: readonly string[] = FORUM_ENTITIES
  .map(schema => schema.tableName ?? schema.name)
  .sort()
