---
title: 数据字典
description: 关键实体的字段、类型、必填、取值与可见性。
sidebar:
  order: 6
lastUpdated: 2026-11-05
---

## 1. Conventions

- 主键为自增整数，附件主键为随机字符串；时间统一为毫秒时间戳，单位为毫秒。
- 状态字段为整数枚举，取值在字段说明中列出；布尔字段使用真/假。
- 「必填」表示写入时必须非空或非零；「可见性」分为公开、成员可见、管理员可见、内部。
- 本表只列关键字段；审计类字段（`create_time`、`update_time`）在多数实体上存在，下文不再逐条重复。

## 2. Identity And Access

### 2.1 User 成员

| 字段 | 类型 | 必填 | 取值 / 约束 | 默认 | 可见性 |
| --- | --- | --- | --- | --- | --- |
| id | bigint | 是 | 自增，对外编码后暴露 | — | 公开 |
| username | varchar(32) | 否 | 唯一；登录名之一 | null | 成员可见 |
| email | varchar(128) | 否 | 唯一；用于通知与找回 | null | 仅本人与管理员 |
| phone | varchar(16) | 否 | 唯一；短信登录名 | null | 仅本人与管理员 |
| email_verified | bool | 是 | 是否验证邮箱 | false | 仅本人 |
| nickname | varchar(16) | 是 | 2–12（中文）/ 2–20（英文） | — | 公开 |
| avatar | text | 否 | 图片地址 | 随机头像 | 公开 |
| gender | varchar(16) | 否 | `Male` / `Female` / 空 | 空 | 公开 |
| birthday | datetime | 否 | — | null | 公开 |
| background_image | text | 否 | 个人中心背景 | 空 | 公开 |
| password | varchar(512) | 否 | 不可逆编码 | 空（第三方注册） | 内部 |
| home_page | varchar(1024) | 否 | 个人主页链接 | 空 | 公开 |
| description | text | 否 | 个人简介 | 空 | 公开 |
| score | int | 是 | ≥0；积分余额 | 0 | 公开 |
| exp | int | 是 | ≥0；累计经验 | 0 | 公开 |
| level | int | 是 | ≥1；由经验推导 | 1 | 公开 |
| status | int | 是 | 0 正常 / 1 禁用 | 0 | 管理员可见 |
| topic_count | int | 是 | ≥0；已发布话题数 | 0 | 公开 |
| comment_count | int | 是 | ≥0 | 0 | 公开 |
| follow_count | int | 是 | ≥0 | 0 | 公开 |
| fans_count | int | 是 | ≥0 | 0 | 公开 |
| roles | text | 否 | 角色编码快照 | 空 | 成员可见 |
| forbidden_end_time | bigint | 是 | 0 表示未禁言 | 0 | 本人可见 |

### 2.2 UserToken 会话令牌

| 字段 | 类型 | 必填 | 取值 / 约束 | 可见性 |
| --- | --- | --- | --- | --- |
| token | varchar(32) | 是 | 唯一；随机串 | 内部 |
| user_id | bigint | 是 | 归属成员 | 内部 |
| expired_at | bigint | 是 | 毫秒时间戳 | 内部 |
| status | int | 是 | 0 正常 / 1 已撤销 | 内部 |

### 2.3 ThirdUser 与 OIDCIdentity

| 实体 | 字段 | 类型 | 约束 |
| --- | --- | --- | --- |
| ThirdUser | user_id | bigint | 与 third_type 组合唯一 |
| ThirdUser | open_id | varchar(64) | 与 third_type 组合唯一 |
| ThirdUser | third_type | varchar(32) | `weixin` / `google` / `github` |
| ThirdUser | extra_data | text | 提供方附加信息，不含访问令牌 |
| OIDCIdentity | provider_key | varchar(64) | 提供方标识 |
| OIDCIdentity | issuer / subject | varchar(512) | 与 provider_key 组合唯一 |
| OIDCIdentity | user_id | bigint | 与 provider_key 组合唯一 |

### 2.4 Role、Permission、RolePermission、UserRole

| 实体 | 字段 | 类型 | 约束 |
| --- | --- | --- | --- |
| Role | code | varchar(64) | 唯一；`owner` 为系统角色 |
| Role | type | int | 0 系统 / 1 自定义 |
| Role | status | int | 0 启用 / 1 停用 |
| Permission | code | varchar(128) | 唯一；以 `dashboard.` 开头 |
| Permission | group_name | varchar(64) | workspace / content / community / growth / system / logs |
| RolePermission | role_id + permission_id | bigint | 组合唯一 |
| UserRole | user_id + role_id | bigint | 组合唯一 |

## 3. Content

### 3.1 Topic 话题

| 字段 | 类型 | 必填 | 取值 / 约束 | 可见性 |
| --- | --- | --- | --- | --- |
| id | bigint | 是 | 对外编码 | 公开 |
| type | int | 是 | 0 讨论 / 1 动态 / 2 问答 | 公开 |
| category_id | bigint | 是 | 节点，必须存在且类型匹配 | 公开 |
| qa_status | varchar(16) | 是 | `unsolved` / `solved` | 公开 |
| accepted_comment_id | bigint | 是 | 0 表示无 | 公开 |
| solved_at | bigint | 是 | 0 表示未解决 | 公开 |
| bounty_score | int | 是 | ≥0；仅问答 | 公开 |
| user_id | bigint | 是 | 作者 | 公开 |
| title | varchar(128) | 条件 | 讨论与问答必填，≤128 字符 | 公开 |
| content_type | varchar(32) | 是 | markdown / html / text | 公开 |
| content | text | 是 | 正文 | 公开 |
| image_list | text | 否 | JSON 数组 | 公开 |
| hide_content | text | 否 | 回复可见内容 | 条件：已回复可见 |
| vote_id | bigint | 是 | 0 表示无投票 | 公开 |
| recommend / recommend_time | bool / bigint | 是 | 推荐标记与时间 | 公开 |
| sticky / sticky_time | bool / bigint | 是 | 置顶标记与时间 | 公开 |
| view_count / comment_count / like_count | bigint | 是 | ≥0 | 公开 |
| status | int | 是 | 0 已发布 / 1 已删除 / 2 待审核 | 公开（仅 0） |
| last_comment_time / last_comment_user_id | bigint | 是 | 最后回复 | 公开 |
| ip / ip_location / user_agent | varchar | 否 | 服务端采集 | 管理员可见 |
| extra_data | text | 否 | 扩展数据 | 内部 |

### 3.2 Comment 评论

| 字段 | 类型 | 必填 | 取值 / 约束 | 可见性 |
| --- | --- | --- | --- | --- |
| id | bigint | 是 | 对外编码 | 公开 |
| user_id | bigint | 是 | 评论者 | 公开 |
| entity_type | varchar(64) | 是 | `topic` / `article` / `comment` | 公开 |
| entity_id | bigint | 是 | 目标编号；`entity_type='comment'` 时为被回复的评论编号 | 公开 |
| content | text | 是 | 纯文本 | 公开 |
| image_list | text | 否 | JSON 数组 | 公开 |
| content_type | varchar(32) | 是 | 固定为 text | 公开 |
| quote_id | bigint | 是 | 0 表示无引用 | 公开 |
| like_count / comment_count | bigint | 是 | ≥0 | 公开 |
| status | int | 是 | 0 正常 / 1 已删除 | 公开（仅 0） |
| ip / ip_location | varchar | 否 | 服务端采集 | 管理员可见 |

评论的层级不落列：回复与父评论之间是 `entity_type='comment'` + `entity_id=父评论编号` 的多态关系，层级（1 为直接评论帖子）与所属话题都从这条父链推导。表结构因此无需 `parent_id` / `depth` 列，既有站点升级时不需要迁移。

### 3.3 Category 节点与 Tag 标签

| 实体 | 字段 | 类型 | 约束 |
| --- | --- | --- | --- |
| Category | parent_id | bigint | 0 为一级；二级同父下名称唯一 |
| Category | type | varchar(16) | `normal`（可承接讨论与动态）/ `qa`（只承接问答） |
| Category | name / logo / description | varchar | 名称 ≤32 字符、唯一 |
| Category | sort_no / status | int | 排序与状态 |
| Tag | name | varchar(32) | 唯一，按名称取或建 |
| TopicTag / ArticleTag | topic_id / article_id + tag_id | bigint | 组合关系，带软删除状态 |

### 3.4 Article 文章

| 字段 | 类型 | 必填 | 约束 |
| --- | --- | --- | --- |
| user_id | bigint | 是 | 作者 |
| title | varchar(128) | 是 | ≤128 字符 |
| summary | text | 否 | 为空时由正文截取 |
| content / content_type | text / varchar(32) | 是 | markdown 或 html |
| cover | text | 否 | 封面地址 |
| status | int | 是 | 0 已发布 / 1 已删除 / 2 待审核 |
| source_url | text | 否 | 原文链接 |
| view_count / comment_count / like_count | bigint | 是 | ≥0 |

### 3.5 Vote、VoteOption、VoteRecord

| 实体 | 字段 | 类型 | 约束 |
| --- | --- | --- | --- |
| Vote | type | int | 1 单选 / 2 多选 |
| Vote | title / expired_at | varchar / bigint | 标题 ≤128；截止时间必须晚于当前 |
| Vote | vote_num | int | 单选固定 1；多选 ≥1 |
| Vote | option_count / vote_count | int | 选项数与已投票数 |
| VoteOption | content / sort_no / vote_count | varchar(256) / int / int | 选项内容 ≤256 |
| VoteRecord | user_id + vote_id | bigint | 组合唯一；option_ids 为逗号分隔 |

### 3.6 Attachment 与 AttachmentDownloadLog

| 实体 | 字段 | 类型 | 约束 |
| --- | --- | --- | --- |
| Attachment | id | varchar(64) | 随机字符串主键 |
| Attachment | topic_id | bigint | 0 表示未绑定 |
| Attachment | user_id | bigint | 上传者 |
| Attachment | file_name / file_url / file_type / file_size | varchar / bigint | 大小单位字节 |
| Attachment | download_score / download_count | int | 积分 ≥0 |
| Attachment | status | int | 0 正常 / 1 删除 |
| DownloadLog | user_id + attachment_id | bigint + varchar | 组合唯一，保证只扣一次 |

## 4. Engagement

| 实体 | 关键字段 | 约束 |
| --- | --- | --- |
| UserLike | user_id、entity_id、entity_type | 三者组合唯一 |
| Favorite | user_id、entity_id、entity_type | 三者组合唯一 |
| UserFollow | user_id、other_id、status | 组合唯一；status 0 无 / 1 单向 / 2 互关 |
| UserFeed | user_id、data_id、data_type、author_id | 组合唯一；按创建时间倒序 |
| CheckIn | user_id、latest_day_name、consecutive_days | user_id 唯一；day_name 为 `yyyyMMdd` |

## 5. Growth

| 实体 | 关键字段 | 约束 |
| --- | --- | --- |
| TaskConfig | group_name、event_type、period、event_count、max_finish_count、score、exp、badge_id、start_time、end_time、status | `event_count` 与 `max_finish_count` 必须 ≥1 |
| UserTaskEvent | user_id、period_key、task_id、event_count、task_finish_count | 三元组唯一 |
| UserTaskLog | user_id、period_key、task_id、finish_no、score、exp、badge_id | 四元组唯一；finish_no 从 1 开始 |
| Badge | name、title、description、icon、sort_no、status | name 唯一，作为稳定标识 |
| UserBadge | user_id、badge_id、source_type、source_id、is_worn | user_id + badge_id 唯一 |
| LevelConfig | level、need_exp、title、status | level 从 1 开始且连续；need_exp 严格递增 |
| UserScoreLog | user_id、source_type、source_id、type、score | type 0 增加 / 1 减少 |
| UserExpLog | user_id、source_type、source_id、type、exp | 来源类型 + 来源编号用于幂等 |

## 6. Notification And Governance

| 实体 | 关键字段 | 约束 |
| --- | --- | --- |
| Message | from_id、user_id、type、title、content、quote_content、extra_data、status | status 0 未读 / 1 已读；type 见通知类型枚举 |
| UserReport | data_id、data_type、user_id、reason、audit_status、audit_time、audit_user_id | audit_status 0 待处理 / 1 已受理 / 2 已驳回 |
| ForbiddenWord | type、word | type 为 `word` 或 `regex` |
| OperateLog | user_id、op_type、data_type、data_id、description、ip、user_agent、referer | 只追加，不修改 |
| EmailLog | to_email、subject、biz_type、status、error_msg | status 0 成功 / 1 失败 |
| EmailCode | user_id、biz_type、email、code、token、used | token 唯一；used 表示已消费 |
| SmsCode | sms_id、phone、code、expire_at、status | sms_id 唯一 |

## 7. Configuration

| 实体 | 关键字段 | 约束 |
| --- | --- | --- |
| SysConfig | key、value、name、description | key 唯一；value 为字符串化 JSON 或标量 |
| DictType | name、code、status、remark | code 唯一 |
| Dict | type_id、parent_id、name、label、value、sort_no、status | type_id + name 唯一 |
| Link | url、title、summary、sort_no、status | 排序按 sort_no 升序 |
| Migration | version、remark、success、error_info、retry_count | version 唯一；保证迁移不重复执行 |
