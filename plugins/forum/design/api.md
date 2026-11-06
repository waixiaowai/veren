---
title: 服务端接口
description: 接口约定、核心接口契约与全量接口索引。
sidebar:
  order: 2
lastUpdated: 2026-11-05
---

## 1. Conventions

### 1.1 Envelope

所有接口返回统一信封，HTTP 状态码仅用于传输层与安装闸门，业务结果在信封内表达。

```ts
interface Envelope<T> {
  success: boolean;
  data: T;
  message: string;      // 失败时为本地化文案
  errorCode: number;    // 0 表示成功
}

interface CursorPage<T> {
  results: T[];
  cursor: string;
  hasMore: boolean;
}

interface OffsetPage<T> {
  results: T[];
  page: { page: number; limit: number; total: number };
}
```

### 1.2 Authentication And Identity

- 登录成功返回令牌，并写入 Cookie（名称 `bbsgo_token`，仅 HTTP 可读，有效期一年）。
- 客户端也可通过 `X-User-Token` 请求头传递同一令牌；请求头优先于 Cookie。
- 令牌默认 7 天过期，可在配置中调整；退出登录即撤销当前令牌。
- 服务端从令牌解析主体，所有写入的用户归属取自该主体；请求体中的成员编号只表示「操作对象」。

### 1.3 Identifiers

- 对外暴露的话题、成员、评论对象编号为不可预测字符串（服务端编码内部主键），客户端不得假设其为数字。
- 管理端接口直接使用内部数字主键，因为这些接口只对已授权管理员开放。
- 附件编号为随机字符串，作为公开标识。

### 1.4 Paging And Filtering

- 前台列表使用游标分页：`cursor` 不传表示第一页，取上一页返回的 `cursor`；`hasMore` 为假表示结束。
- 运营台列表使用页式分页：`page` 从 1 开始，`limit` 默认 20、上限 100，返回总数。
- 游标分页基于主键排序，插入新数据不会造成翻页重复或遗漏；页式分页允许在数据变化时出现轻微漂移。

### 1.5 Errors

错误码语义见 [错误码与状态模型](./errors/)；接口只引用码，不重复定义语义。通用业务错误统一为 `-1`，`message` 承载可直接展示的本地化文案。

### 1.6 Content Types And Limits

| 项 | 约定 |
| --- | --- |
| 请求体 | JSON 或表单；文件上传为 `multipart/form-data` |
| 标题 | 讨论与问答 ≤128 字符；文章 ≤128 字符 |
| 正文 | 必填；`markdown` 或 `html`；动态固定为纯文本 |
| 评论正文 | 必填，纯文本，可带图片列表 |
| 图片单文件 | 默认 ≤10 MB |
| 附件单文件 | 由附件配置决定，默认 10 MB；每帖默认 ≤5 个 |

## 2. Install

### 2.1 Install Status

接口：`GET /api/install/status`。

用途：查询初始化状态，安装闸门放行的极少数接口之一。认证：无。

响应：

```ts
interface InstallStatusData {
  installed: boolean;
  dbType: "mysql" | "postgresql" | "sqlite";
  dockerBuiltinDbType: string;
  dockerBuiltinMysql: boolean;
}
```

### 2.2 Database Connection Test

接口：`POST /api/install/test_db_connection`。

用途：在真正安装前验证数据库可连通且为空库。认证：无（仅未安装时有效）。请求体：数据库配置。响应：`null`；失败返回原因（超时、不可达、非空库）。

```json
{ "type": "mysql", "host": "127.0.0.1", "port": "3306", "database": "bbsgo", "username": "root", "password": "***" }
```

### 2.3 Install Submission

接口：`POST /api/install/install`。

用途：执行初始化。认证：需要一次性安装口令。请求体：

```json
{
  "siteTitle": "我的社区",
  "siteDescription": "一个自托管社区",
  "baseURL": "https://bbs.example.com/",
  "dbConfig": { "type": "sqlite" },
  "username": "admin",
  "password": "********",
  "avatar": "",
  "language": "zh-CN",
  "setupToken": "由启动日志或配置文件获得"
}
```

响应：`true`。错误：口令不匹配、已安装、密码不合规、库非空、迁移失败，均以文案说明；失败后不写已安装标记，可修复后重试。

## 3. Account

### 3.1 Sign Up

接口：`POST /api/login/signup`。

用途：注册并直接登录。认证：无。请求体（表单或 JSON）：用户名、邮箱、密码、确认密码、昵称、验证码标识与验证码、协议版本、跳转地址。

响应：`{ token, user, redirect }`，其中 `user` 为成员资料（含角色与权限）。错误：验证码 1000；账号或邮箱已存在（通用码）；密码不合规（通用码）。

### 3.2 Sign In

接口：`POST /api/login/signin`。

用途：账号密码登录。认证：无。请求体：登录名（用户名、邮箱或手机号）、密码、验证码、协议版本、跳转地址。

响应同 3.1。错误：验证码 1000；凭据错误（通用码，不区分账号不存在与密码错误）；成员禁用 1002；登录方式被关闭（通用码，站长除外）。

### 3.3 Sign Out

接口：`POST /api/login/signout`。

用途：撤销当前令牌。认证：可选（已登录时撤销，未登录也返回成功）。响应：`null`。

### 3.4 Request Password Reset

接口：`POST /api/login/send_reset_password_email`。

用途：发送重置密码邮件。认证：无。请求体：邮箱、验证码。响应：`null`。规则：无论邮箱是否存在都返回成功，避免枚举账号。

### 3.5 Reset Password

接口：`POST /api/login/reset_password`。

用途：以邮件令牌重置密码。认证：无。请求体：令牌、新密码、确认密码。响应：`null`。错误：令牌无效或过期（通用码）；密码不合规。

### 3.6 Current Principal

接口：`GET /api/user/current`。

用途：读取当前主体。认证：可选。响应：`UserProfile` 或 `null`。

```ts
interface UserProfile {
  id: string;
  username: string;
  nickname: string;
  avatar: string;
  smallAvatar: string;
  description: string;
  gender: string;
  birthday: string | null;
  homePage: string;
  backgroundImage: string;
  score: number;
  exp: number;
  level: number;
  levelTitle: string;
  expProgress: { currentExp: number; level: number; levelTitle: string; expInCurrentLevel: number; expNeedForNextLevel: number; expProgressPercent: number; isMaxLevel: boolean } | null;
  topicCount: number;
  commentCount: number;
  fansCount: number;
  followCount: number;
  roles: string[];
  permissions: string[];
  email: string;
  emailVerified: boolean;
  passwordSet: boolean;
  forbidden: boolean;
  createTime: number;
}
```

### 3.7 其余账号接口

| 方法与路径 | 用途 | 认证 | 要点 |
| --- | --- | --- | --- |
| POST /api/user/update/:id | 更新资料 | 登录，本人或站长 | 昵称、主页、描述、性别 |
| POST /api/user/update_avatar | 更新头像 | 登录 | 表单字段为上传后的地址 |
| POST /api/user/set_username | 设置用户名 | 登录 | 唯一性校验 |
| POST /api/user/set_email | 设置邮箱 | 登录 | 唯一性校验，重置验证状态 |
| POST /api/user/set_password | 首次设置密码 | 登录 | 仅未设密码时可调用 |
| POST /api/user/update_password | 修改密码 | 登录 | 需要旧密码 |
| POST /api/user/set_background_image | 设置主页背景 | 登录 | — |
| POST /api/user/send_verify_email | 发送验证邮件 | 登录 | 需已填写邮箱 |
| POST /api/user/verify_email | 验证邮箱 | 无（凭令牌） | 令牌一次性 |
| GET /api/user/wx_bind_info 等 | 第三方绑定状态 | 登录 | 微信、Google、GitHub 三组 |
| POST /api/login/wx_bind、wx_unbind 等 | 绑定与解绑 | 登录 | 解绑后不能再以该方式登录 |
| POST /api/login/login_sms_code、login_sms | 短信验证码与登录 | 无 | 需配置短信服务 |
| GET /api/login/wx_login_config 等 | 第三方登录配置 | 无 | 返回授权地址、应用标识与状态串 |
| POST /api/login/oidc_login_submit | OIDC 登录 | 无 | 以发行方与主体唯一绑定 |

## 4. Publish

### 4.1 Topic List

接口：`GET /api/topic/topics`。

用途：话题列表。认证：可选。

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| categoryId | number | 否 | 0 最新、-1 推荐、-2 关注、正数为节点 |
| cursor | string | 否 | 上一页返回的游标 |
| qaStatus | string | 否 | `unsolved` 或 `solved`，仅问答 |
| sort | string | 否 | 默认按最后回复时间，可选最新 |

响应：`CursorPage` 结构（元素为 `TopicSummary`），字段含编号、类型、标题、摘要、作者、节点、标签、计数、是否置顶推荐、问答状态与悬赏。规则：只返回已发布内容；关注流需要登录。

### 4.2 Topic Detail

接口：`GET /api/topic/:id`。

用途：话题详情。认证：可选。响应：话题详情（正文、目录、图片、投票、附件、悬赏、采纳答案编号、是否已赞已藏）。副作用：浏览数加一。错误：不存在或已删除返回通用码。

### 4.3 Create Topic

接口：`POST /api/topic/create`。

用途：发布话题、动态或问答。认证：必须登录且通过写入资格检查。

请求体：

```ts
interface CreateTopicRequest {
  type: 0 | 1 | 2;              // 0 讨论、1 动态、2 问答
  categoryId: number;
  title?: string;
  content: string;
  contentType: "markdown" | "html" | "text";
  hideContent?: string;
  tags: string[];
  imageList: { url: string }[];
  vote?: { type: 1 | 2; title: string; expiredAt: number; voteNum: number; options: { content: string }[] };
  bountyScore?: number;
  attachmentIds: string[];
  captchaId?: string;
  captchaCode?: string;
  captchaProtocol?: 1 | 2;
}
```

响应：话题摘要（含编号与状态）。错误：未登录 1；禁言 1001；禁用 1002；观察期 1003；验证码 1000；邮箱未验证 1004；节点不匹配、悬赏越界、积分不足、附件越权为通用码。

### 4.4 Edit Topic

接口：`POST /api/topic/edit/:id`。

用途：编辑话题。认证：作者或站长。请求体：节点、标题、正文、回复可见内容、标签全量、附件全量。响应：`null`。错误：非作者且非站长返回通用码「无权限」。

### 4.5 Delete Topic

接口：`POST /api/topic/delete/:id`。

用途：删除话题。认证：作者或具备删除权限的管理员。响应：`null`。规则：问答未采纳时退还悬赏；附件与标签软删除；计数回退。

### 4.6 Accept Answer

接口：`POST /api/topic/accept_answer/:id` 与 `POST /api/topic/unaccept_answer/:id`。

用途：采纳或取消采纳答案。认证：题主或管理员。请求体：`{ commentId }`。响应：`null`。规则：重复采纳同一答案不重复结算；取消采纳需冲正悬赏。

### 4.7 其余发布接口

| 方法与路径 | 用途 | 认证 |
| --- | --- | --- |
| GET /api/topic/categories、/category_navs、/category | 节点树、导航节点、单节点 | 无 |
| GET /api/topic/edit/:id | 编辑表单数据 | 作者或站长 |
| POST /api/topic/recommend/:id、/sticky/:id | 推荐与置顶 | 对应权限 |
| GET /api/topic/recent、/user_topics、/tag/topics、/recentlikes/:id | 最新、成员、标签、最近点赞 | 无 |
| GET /api/topic/hide_content | 回复可见内容 | 登录且已回复 |
| POST /api/article/create、/edit/:id、/delete/:id | 文章发布、编辑、删除 | 登录 / 作者或站长 |
| GET /api/article/articles、/user_articles、/tag/articles、/:id、/redirect/:id | 文章列表、成员文章、标签文章、详情、跳转 | 无 |
| POST /api/article/favorite/:id | 收藏文章 | 登录 |

## 5. Discussion

### 5.1 Comment List

接口：`GET /api/comment/comments`。

用途：一级评论列表。认证：可选。参数：`entityType`（topic/article）、`entityId`（对外编号）、`cursor`。响应：`CursorPage` 结构（元素为 `CommentView`）。规则：首屏若存在采纳答案，则置顶且占一个位置。

### 5.2 Create Comment

接口：`POST /api/comment/create`。

用途：发表评论或回复。认证：登录且通过写入资格检查。请求体：

```ts
interface CreateCommentRequest {
  targetKind: "topic" | "article" | "comment";  // comment = 回复某条评论
  targetId: string;                             // 话题/文章编号，或被回复的评论编号
  postId: string;                               // 所属话题编号
  content: string;
  imageList?: string;                           // JSON 字符串，元素为 { url }
  quoteId?: number;
}
```

响应：`{ commentId }`。错误：目标不存在、正文为空为通用码；频控命中直接拒绝（不落待审核）；回复层级超过 10 层时拒绝并说明「不支持更深层的回复」。

规则：`targetKind` 为 `comment` 时，`targetId` 是**被回复的那条评论**，回复的层级由它推导（父级层级加一），所属话题同样由它推导——请求里的 `postId` 不决定回复落在哪一楼。

### 5.3 Delete Comment

接口：`POST /api/comment/delete/:id`。

用途：删除评论。认证：作者或具备评论删除权限的管理员。响应：`null`。规则：软删除并回退父级计数。

### 5.4 Reply List

接口：`GET /api/comment/replies`。

用途：某条评论下的直接回复列表（任意层级皆可，不限于第二层）。认证：可选。参数：`commentId`、`cursor`、`limit`。响应：`CursorPage` 结构（元素为 `CommentView`），按主键正序。

### 5.5 Topic Comment Tree

接口：`GET /api/topic/:id` 的响应里已含整楼。

话题详情一次带回**整楼评论树**：`comments` 的每个元素是 `{ id, depth, author, body, createdAt, likeCount, replies }`，`depth` 自 1 起（1 为直接评论帖子），`replies` 是直接回复、最早在前，叶子节点为空数组。层级最深 10 层。

### 5.5 Cast Vote

接口：`POST /api/vote/cast` 与 `GET /api/vote/:id`。

用途：投票投递与读取。认证：投递需登录，读取可选。请求体：`{ voteId, optionIds }`。规则：过期拒绝；单选必须一项；多选不超过可投数；每人每投票一次，重复投递返回已投票。

## 6. Engagement

| 方法与路径 | 用途 | 认证 | 要点 |
| --- | --- | --- | --- |
| POST /api/like/like、/unlike | 点赞与取消 | 登录 | 重复调用幂等 |
| GET /api/like/liked_ids | 批量查询是否已赞 | 可选 | `entityType` 与逗号分隔编号 |
| GET /api/like/liked | 点赞成员列表 | 可选 | 游标分页 |
| POST /api/favorite/add、/delete | 收藏与取消 | 登录 | 请求体为实体类型与编号 |
| GET /api/user/favorites | 我的收藏 | 登录 | 游标分页 |
| POST /api/fans/follow、/unfollow | 关注与取关 | 登录 | 计数对称更新 |
| GET /api/fans/is_followed | 是否已关注 | 可选 | — |
| GET /api/fans/fans、/followed | 粉丝与关注列表 | 可选 | 游标分页 |
| GET /api/fans/recent/fans、/recent/follow | 最近粉丝与关注 | 可选 | 限制条数 |
| POST /api/checkin/checkin | 签到 | 登录 | 同日重复拒绝 |
| GET /api/checkin/checkin | 今日签到状态 | 可选 | 返回连续天数与是否已签 |
| GET /api/checkin/rank | 今日签到榜 | 无 | 按签到先后 |

## 7. Growth

| 方法与路径 | 用途 | 认证 | 要点 |
| --- | --- | --- | --- |
| GET /api/task/groups | 任务分组 | 无 | 新手、每日、成就 |
| GET /api/task/tasks | 任务列表与我的进度 | 可选 | 支持 `groupName` 过滤；未登录只返回配置 |
| GET /api/badge/badges | 成员徽章 | 可选 | 参数 `userId` |
| GET /api/user/score_logs | 积分流水 | 登录 | 游标分页 |
| GET /api/user/score/rank | 积分排行 | 无 | 取前若干名 |

## 8. Notification

| 方法与路径 | 用途 | 认证 | 要点 |
| --- | --- | --- | --- |
| GET /api/user/msg_recent | 未读数与最近三条 | 可选 | 未登录返回零与空列表 |
| GET /api/user/messages | 消息列表 | 登录 | 读取后将该成员全部消息标记已读 |

## 9. Discovery And Site

| 方法与路径 | 用途 | 认证 | 要点 |
| --- | --- | --- | --- |
| GET /api/search/topic、/article、/user | 全文检索 | 无 | `keyword` 必填；可选节点、时间范围、游标 |
| GET /api/config/configs | 公开配置 | 无 | 不含凭据 |
| GET /api/config/about | 关于页内容 | 无 | 本地化文本 |
| GET /api/link/list、/top_links | 友链列表与前若干条 | 无 | 按排序 |
| GET /api/captcha/request、/verify、/request_angle | 图形验证码 | 无 | 两代协议 |
| GET /sitemap.xml | 站点地图入口 | 无 | 已配置重定向，未配置 404 |

## 10. Media

| 方法与路径 | 用途 | 认证 | 要点 |
| --- | --- | --- | --- |
| POST /api/upload | 图片上传 | 登录 | 表单文件字段；返回地址 |
| POST /api/attachment/upload | 附件上传 | 登录 | 需附件开启；扩展名白名单；可带下载积分 |
| GET /api/attachment/download/:id | 附件下载 | 登录 | 计费后 302 到存储地址 |
| POST /api/attachment/update_download_score | 修改下载积分 | 登录（本人） | 仅作者可改 |
| POST /api/user-report/submit | 举报内容 | 登录 | 目标类型与理由 |

## 11. Console

### 11.1 Console Overview

接口：`GET /api/admin/common/overview`。

用途：运营台概览。认证：管理员，权限 `dashboard.view`。响应：

```ts
interface OverviewData {
  metrics: { totalUsers: number; totalTopics: number; totalArticles: number; todayUsers: number; todayTopics: number };
  pending: { pendingTopics: number; pendingArticles: number; pendingReports: number; failedEmails: number };
  recent: { topics: { id: number; title: string; createTime: number }[]; users: { id: number; nickname: string; createTime: number }[] };
}
```

### 11.2 列表与写操作通用约定

- 列表统一 `POST`，表单字段包含 `page`、`limit` 与筛选字段；响应为 `OffsetPage`。
- 删除与批量操作以 `POST` 携带编号执行；删除为软删除。
- 所有写操作在服务端复核权限码，不依赖前端按钮状态。

### 11.3 接口索引

| 资源 | 路径前缀 | 主要操作 | 权限码前缀 |
| --- | --- | --- | --- |
| 概览 | /api/admin/common | overview、任务事件类型 | dashboard.view |
| 角色 | /api/admin/role | 列表、详情、创建、编辑、删除、排序、权限分配 | dashboard.role.* |
| 成员 | /api/admin/user | 列表、创建、编辑、禁言、改密、重置密码、同步计数 | dashboard.user.* |
| 话题 | /api/admin/topic | 列表、详情、审核、删除、恢复、推荐、置顶、采纳与改判 | dashboard.topic.* |
| 文章 | /api/admin/article | 列表、详情、编辑、审核、删除、标签维护 | dashboard.article.* |
| 评论 | — | 删除由前台接口按权限执行 | dashboard.comment.delete |
| 节点 | /api/admin/category | 列表、创建、编辑、删除、排序、选项 | dashboard.category.* |
| 友链 | /api/admin/link | 列表、创建、编辑、删除、排序 | dashboard.link.* |
| 违禁词 | /api/admin/forbidden-word | 列表、创建、编辑、删除 | dashboard.forbiddenWord.* |
| 配置 | /api/admin/sys-config | 列表、读取、保存 | dashboard.setting.* |
| 字典 | /api/admin/dict、/api/admin/dict-type | 列表、创建、编辑、删除、排序 | dashboard.setting.* |
| 任务 | /api/admin/task-config | 分组、列表、创建、编辑、删除、排序 | dashboard.task.* |
| 徽章 | /api/admin/badge、/api/admin/user-badge | 列表、创建、编辑、删除、排序；成员徽章查询 | dashboard.badge.* / dashboard.userBadge.view |
| 等级 | /api/admin/level-config | 列表、全量保存 | dashboard.level.* |
| 流水 | /api/admin/user-score-log、/user-exp-log、/user-task-log | 列表与详情 | dashboard.userExpLog.view / dashboard.userTaskLog.view |
| 举报 | /api/admin/user-report | 列表、创建、编辑、处置 | dashboard.userReport.* |
| 邮件日志 | /api/admin/email-log | 列表、详情 | dashboard.emailLog.view |
| 操作日志 | /api/admin/operate-log | 列表、详情 | dashboard.operateLog.view |
| 检索 | /api/admin/search | 重建与状态 | dashboard.search.reindex |
| 站点地图 | /api/admin/seo | 生成与状态 | dashboard.sitemap.generate |
| 投票 | /api/admin/vote、/vote-option、/vote-record | 列表与维护 | dashboard.setting.view |

## 12. Interface Index

```text
安装      GET  /api/install/status · POST /api/install/test_db_connection · POST /api/install/install
账号      POST /api/login/{signup,signin,signout,send_reset_password_email,reset_password}
          POST /api/login/{login_sms_code,login_sms,google_login_submit,google_one_tap,github_login_submit,wx_login_submit,wx_bind,wx_unbind,google_bind,google_unbind,github_unbind,oidc_login_submit}
          GET  /api/login/{wx_login_config,google_login_config,github_login_config,oidc_login_config}
          GET  /api/user/current · POST /api/user/{update/:id,update_avatar,set_username,set_email,set_password,update_password,set_background_image,send_verify_email,verify_email,forbidden}
发布      GET  /api/topic/{category_navs,categories,category,recent,user_topics,topics,tag/topics,recentlikes/:id,hide_content,:id,edit/:id}
          POST /api/topic/{create,edit/:id,delete/:id,recommend/:id,sticky/:id,accept_answer/:id,unaccept_answer/:id,favorite/:id}
          GET  /api/article/{articles,user_articles,tag/articles,redirect/:id,:id,edit/:id}
          POST /api/article/{create,edit/:id,delete/:id,favorite/:id}
讨论      GET  /api/comment/{comments,replies} · POST /api/comment/{create,delete/:id}
          POST /api/vote/cast · GET /api/vote/:id
互动      POST /api/like/{like,unlike} · GET /api/like/{liked_ids,liked}
          POST /api/favorite/{add,delete} · GET /api/user/favorites
          POST /api/fans/{follow,unfollow} · GET /api/fans/{is_followed,fans,followed,recent/fans,recent/follow}
          POST /api/checkin/checkin · GET /api/checkin/{checkin,rank}
成长      GET  /api/task/{tasks,groups} · GET /api/badge/badges · GET /api/user/{score_logs,score/rank}
通知      GET  /api/user/{msg_recent,messages}
发现      GET  /api/search/{topic,article,user} · GET /api/config/{configs,about} · GET /api/link/{list,top_links}
媒体      POST /api/upload · POST /api/attachment/{upload,update_download_score} · GET /api/attachment/download/:id
举报      POST /api/user-report/submit
运营台    POST /api/admin/<resource>/{list,create,update,delete,audit}（按资源支持）
          GET  /api/admin/common/{overview,task_event_types} · GET /api/admin/search/reindex/status · POST /api/admin/search/reindex
          GET  /api/admin/seo/sitemap/status · POST /api/admin/seo/sitemap/generate
```
