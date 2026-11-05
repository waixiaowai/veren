---
title: 页面组件
description: 路由与页面薄封装、URL 状态、四态与转场规则。
sidebar:
  order: 4
lastUpdated: 2026-11-05
---

## 1. Scope

页面组件只负责路由参数解析、组件组装与页面级交互编排，不重复实现业务请求逻辑。所有可分享、可恢复的页面状态来自 URL 查询参数；不适合放 URL 的状态使用本地持久化，并写明优先级与失效时机。

## 2. Page Inventory

| 页面组件 | 路由 | 路由参数 | URL 状态 | 主要组成 |
| --- | --- | --- | --- | --- |
| HomePage | `/` | — | `feed`、`cursor` | MainShell、TopicsNav、TopicList、HomeAside |
| TopicListPage | `/topics` | — | `cursor` | 列表 + 加载更多 |
| CategoryTopicsPage | `/topics/category/:id` | `id` | `sub`、`sort`、`cursor` | 子节点导航、置顶区、列表 |
| TagTopicsPage | `/topics/tag/:id` | `id` | `cursor` | 标签头、列表 |
| TopicDetailPage | `/topic/:id` | `id` | `commentCursor` | 详情、投票、附件、评论区、操作栏 |
| TopicCreatePage | `/topic/create` | — | `type`、`category` | 表单与编辑器 |
| TopicEditPage | `/topic/edit/:id` | `id` | — | 表单（预填） |
| ArticleListPage | `/articles` | — | `cursor` | 列表 |
| TagArticlesPage | `/articles/tag/:id` | `id` | `cursor` | 标签头、列表 |
| ArticleDetailPage | `/article/:id` | `id` | `commentCursor` | 正文、目录、评论 |
| ArticleEditorPage | `/article/create`、`/article/edit/:id` | `id`（编辑） | — | 编辑器、封面上传 |
| SearchPage | `/search` | — | `q`、`type`、`category`、`range`、`cursor` | 搜索框、筛选、结果 |
| TasksPage | `/tasks` | — | `group` | 任务分组、任务卡、签到 |
| LinksPage | `/links` | — | — | 友链网格 |
| AboutPage | `/about` | — | — | 富文本 |
| SignInPage | `/user/signin` | — | `redirect`、`mode` | 登录表单、第三方按钮 |
| SignUpPage | `/user/signup` | — | `redirect` | 注册表单 |
| ForgotPasswordPage | `/user/password/forgot` | — | — | 邮箱表单 |
| ResetPasswordPage | `/user/password/reset` | — | `token` | 新密码表单 |
| EmailVerifyPage | `/user/email/verify` | — | `token` | 验证结果 |
| UserProfilePage | `/user/:userId` | `userId` | `tab` | 资料头、内容列表、关注按钮 |
| UserArticlesPage | `/user/:userId/articles` | `userId` | `cursor` | 列表 |
| UserBadgesPage | `/user/:userId/badges` | `userId` | — | 徽章网格 |
| UserRelationsPage | `/user/:userId/fans`、`/followed` | `userId` | `cursor` | 关系列表 |
| MyProfilePage | `/user/profile` | — | — | 个人中心 |
| AccountSettingsPage | `/user/profile/account` | — | `section` | 账号设置分区 |
| FavoritesPage | `/user/favorites` | — | `cursor` | 收藏列表 |
| MessagesPage | `/user/messages` | — | `cursor` | 消息列表 |
| ScoresPage | `/user/scores` | — | `cursor` | 积分流水 |
| DashboardHomePage | `/dashboard` | — | — | 指标、待办、最近内容 |
| DashboardResourcePage | `/dashboard/<resource>` | — | `page`、`limit` 与筛选键 | 表格、筛选、抽屉 |
| InstallPage | `/install` | — | `step` | 三步引导 |
| NotFoundPage | 未匹配 | — | — | 说明与返回首页 |

## 3. URL State Contract

| 键 | 类型 | 默认 | 非法值处理 | 写入方式 |
| --- | --- | --- | --- | --- |
| `cursor` | string | 空（第一页） | 清空并从第一页开始 | `replace`（滚动加载不产生历史记录） |
| `q` | string | 空 | 去首尾空格，超长截断 | `push`（提交搜索时） |
| `type` | 枚举 | `topic` | 回退默认并提示 | `push` |
| `category` | number | 空 | 非数字忽略 | `push` |
| `range` | number | 空 | 非法忽略 | `push` |
| `page` / `limit` | number | 1 / 20 | 非数字回退默认，超上限截断 | `push` |
| `tab`、`section`、`group` | string | 各页默认首项 | 回退默认 | `push` |
| `token` | string | 空 | 缺失展示失效态 | 不写回 URL，原样读取 |
| `redirect` | string | 空 | 仅允许站内相对路径 | `push`（登录成功后消费） |

规则：筛选变化必须重置分页；密码、令牌之外的敏感信息不入 URL；服务端数据不序列化进 URL，恢复参数后重新请求。

## 4. Persistence

| 内容 | 存放 | 有效期 | 清理时机 |
| --- | --- | --- | --- |
| 主题偏好 | 本地存储 | 长期 | 用户清除浏览器数据 |
| 语言偏好 | 本地存储 | 长期 | 同上 |
| 运营台侧栏展开状态 | 本地存储 | 长期 | 同上 |
| 发布中的草稿 | 本地存储 | 24 小时 | 发布成功或手动清空 |
| 未完成上传的附件编号 | 内存 | 页面生命周期 | 离开页面即丢弃（服务端附件仍保留待编辑） |

恢复优先级：URL 参数 > 本地持久化 > 默认值；登录态由服务端会话决定，不本地缓存。

## 5. Page States

| 页面类型 | 加载 | 空 | 失败 | 无权限 |
| --- | --- | --- | --- | --- |
| 列表页 | 骨架列表 | 说明用途 + 发布入口 | 保留已加载内容 + 重试 | 不适用（公开） |
| 详情页 | 骨架正文 | 目标不存在 | 重试 + 返回列表 | 写操作隐藏或引导登录 |
| 编辑页 | 表单骨架 | 不适用 | 重试 + 返回详情 | 提示无权限并返回 |
| 成员中心 | 骨架 | 说明 + 引导发布 | 重试 | 未登录跳转登录 |
| 运营台 | 表格骨架 | 筛选无结果给清除筛选 | 重试 + 保留筛选 | 无权限页 + 返回概览 |
| 安装页 | 状态检查中 | 不适用 | 就地错误与原因 | 已安装时跳转首页 |

部分可用：详情页正文加载成功但评论失败时，正文正常展示，评论区显示局部错误与重试，不整页失败。

## 6. Transitions

- 路由切换使用淡入，时长取 `base`；进入弹层使用 `slow`。刷新与前进后退可重放转场，但转场不修改 URL、不重复请求。
- 视觉位置恢复优先于进场动画：从列表进入详情再返回时，先恢复滚动位置，再播放淡入。
- 提交成功后跳转：新内容进入详情；待审核内容进入个人中心并提示审核中；运营台保存后留在当前页并重新取数。
- 未登录拦截：跳转登录页并携带 `redirect`，登录成功后回跳，不产生额外历史记录。
