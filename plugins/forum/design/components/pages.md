---
title: 页面组件
description: 路由与页面薄封装、URL 状态、四态与转场规则；逐页标注交付形态、现状与明确不做的项。
sidebar:
  order: 4
lastUpdated: 2026-11-06
---

## 1. Scope

页面组件只负责路由参数解析、组件组装与页面级交互编排，不重复实现业务请求逻辑。所有可分享、可恢复的页面状态来自 URL 查询参数；不适合放 URL 的状态使用本地持久化，并写明优先级与失效时机。

**读这一页之前先记住三件事。本文件是「页面职责与契约」清单，不是「已交付界面」清单。**

1. **本宿主没有站点自己的路由与外壳。** 论坛在宿主里只有两种交付形态：
   - **面板**：`@veren/forum-ui` 注册在宿主主面板里的一个侧栏入口，当前只有 3 屏——首页流、话题详情、我的消息。
   - **页面会话**：`@veren/forum-app` 登记的应用页面，URL 形如 `/apps/forum/<path>`，正文是给模型读的 Markdown，不是给人在表单里打字的界面。
2. **界面状态不在这里判。** 面板的界面状态以 [页面设计 §1](../experience/pages/) 的 9 行状态表为准；本文件声明的是页面职责与契约。
3. **「在清单里」不等于「已交付」。** 每一页的交付形态与现状见 §2 的「交付状态」列；有书面决定不做、或在本宿主结构上不适用的项集中列在 §2.2；§3–§6 是站点形态的契约，在本宿主内的适用范围逐节注明。

导致最多误解的一点，正是把本文件当成交付清单：它写的 33 条路由属于「自带路由与外壳的独立站点」，而本宿主两者都没有，因此映射是显式的——一个产品端一个应用，一页一个页面会话（见 `plugins/forum-app/src/catalog.ts` 的模块注释）。

## 2. Page Inventory

交付状态图例：

- **面板·已交付**：在 `@veren/forum-ui` 面板里可用。
- **页面会话·已登记**：在 `@veren/forum-app` 注册，可按 `/apps/forum/<path>` 打开，供模型读取；读取是否正确按 §2.3 的已知偏差。
- **仅接口·无页面**：能力在 HTTP API 上，但没有面板页也没有页面会话。
- **未实现**：没有页面，也没有对应接口（或只有写接口、没有读接口）。
- **明确不做**：有书面决定不做这种页面；能力若仍需要，走接口或别处（理由见 §2.2）。
- **不适用**：宿主结构上不存在的页面（例如 404），不是能力缺口。

| 页面组件 | 路由（参数 · URL 状态） | 交付状态 | 去向 / 原因 | 主要组成 |
| --- | --- | --- | --- | --- |
| HomePage | `/` · `feed`、`cursor` | 面板·已交付（+页面会话） | 面板 `FeedPage`；页面会话 `/apps/forum/home` | MainShell、TopicsNav、TopicList、HomeAside |
| TopicListPage | `/topics` · `cursor` | 页面会话·已登记 | `/apps/forum/topics`；面板无独立列表页（首页流兼任） | 列表 + 加载更多 |
| CategoryTopicsPage | `/topics/category/:id` · `id`；`sub`、`sort`、`cursor` | 未实现 | 节点没有独立页；筛选被吸收为面板首页的板块筛选（`CategoryChips` + `categoryId`） | 子节点导航、置顶区、列表 |
| TagTopicsPage | `/topics/tag/:id` · `id`；`cursor` | 未实现 | 无接口；标签只在详情页展示 | 标签头、列表 |
| TopicDetailPage | `/topic/:id` · `id`；`commentCursor` | 面板·已交付（+页面会话） | 面板 `TopicPage`；页面会话 `/apps/forum/topic/:id`。面板只做阅读、回复与采纳，点赞·收藏·举报·编辑未做 | 详情、投票、附件、评论区、操作栏 |
| TopicCreatePage | `/topic/create` · `type`、`category` | 明确不做（页面会话）；面板规划中；接口可用 | `compose` 刻意不登记；面板无表单；`POST /api/topic/create` 可用 | 表单与编辑器 |
| TopicEditPage | `/topic/edit/:id` · `id` | 仅接口·无页面 | `POST /api/topic/edit/:id` | 表单（预填） |
| ArticleListPage | `/articles` · `cursor` | 页面会话·已登记；面板规划中 | `/apps/forum/articles` | 列表 |
| TagArticlesPage | `/articles/tag/:id` · `id`；`cursor` | 未实现 | 无接口无页 | 标签头、列表 |
| ArticleDetailPage | `/article/:id` · `id`；`commentCursor` | 页面会话·已登记；面板规划中 | `/apps/forum/article/:id` | 正文、目录、评论 |
| ArticleEditorPage | `/article/create`、`/article/edit/:id` · `id`（编辑） | 仅接口·无页面；面板规划中 | create / edit / delete 接口有 | 编辑器、封面上传 |
| SearchPage | `/search` · `q`、`type`、`category`、`range`、`cursor` | 页面会话·已登记；面板规划中 | `/apps/forum/search?q=关键词` | 搜索框、筛选、结果 |
| TasksPage | `/tasks` · `group` | 页面会话·已登记 | `/apps/forum/tasks`（第 48 轮补登记；正文目前是静态说明，不读数据） | 任务分组、任务卡、签到 |
| LinksPage | `/links` · — | 仅接口·无页面 | 只有运营台 `admin.link.*` 增删改查 | 友链网格 |
| AboutPage | `/about` · — | 未实现（被侧栏卡片替代） | 首页侧栏「关于社区」卡片，没有独立页 | 富文本 |
| SignInPage | `/user/signin` · `redirect`、`mode` | 仅接口·无页面 | `POST /api/login/signin`（auth-core）；宿主 `/login` 是 web-login-gate 的另一套账号库，不替代本站登录 | 登录表单、第三方按钮 |
| SignUpPage | `/user/signup` · `redirect` | 仅接口·无页面 | `/api/login/signup` | 注册表单 |
| ForgotPasswordPage | `/user/password/forgot` · — | 未实现（无接口） | auth-core 有 `requestPasswordReset` 能力，但未映射路由 | 邮箱表单 |
| ResetPasswordPage | `/user/password/reset` · `token` | 未实现（无接口） | 同上 | 新密码表单 |
| EmailVerifyPage | `/user/email/verify` · `token` | 仅接口·无页面 | `GET /api/user/verify_email` | 验证结果 |
| UserProfilePage | `/user/:userId` · `userId`；`tab` | 仅接口·无页面；面板规划中 | `GET /api/user/:id` | 资料头、内容列表、关注按钮 |
| UserArticlesPage | `/user/:userId/articles` · `userId`；`cursor` | 未实现 | 无接口无页 | 列表 |
| UserBadgesPage | `/user/:userId/badges` · `userId` | 未实现 | 无接口无页 | 徽章网格 |
| UserRelationsPage | `/user/:userId/fans`、`/followed` · `userId`；`cursor` | 未实现 | 只有 follow / unfollow 写接口，列表接口没有 | 关系列表 |
| MyProfilePage | `/user/profile` · — | 仅接口·无页面 | `GET /api/user/current` | 个人中心 |
| AccountSettingsPage | `/user/profile/account` · `section` | 仅接口·无页面 | 写接口齐全：头像、用户名、邮箱、密码、邮箱验证 | 账号设置分区 |
| FavoritesPage | `/user/favorites` · `cursor` | 页面会话·已登记；面板无入口 | `/apps/forum/user/favorites` | 收藏列表 |
| MessagesPage | `/user/messages` · `cursor` | 面板·已交付（+页面会话） | 面板 `InboxPage`；页面会话 `/apps/forum/user/messages` | 消息列表 |
| ScoresPage | `/user/scores` · `cursor` | 未实现 | 无接口无页 | 积分流水 |
| DashboardHomePage | `/dashboard` · — | 页面会话·已登记；面板组件无入口 | `/apps/forum/dashboard`；面板 `ConsolePage` 已写好但没有入口 | 指标、待办、最近内容 |
| DashboardResourcePage | `/dashboard/<resource>` · `page`、`limit` 与筛选键 | 明确不做（通用页）；页面会话·已登记（4 个具体资源页，均只读） | 通用参数页被具体页替代：话题、成员、举报、设置（概览见上一行）；其余资源只有部分接口、无页面 | 表格、筛选、抽屉 |
| InstallPage | `/install` · `step` | 明确不做 | 安装发生在任何会话存在之前，不注册页面；`GET/POST /api/install/*` | 三步引导 |
| NotFoundPage | 未匹配 · — | 不适用（宿主负责） | 未匹配路径由宿主路由负责，论坛没有自己的路由层 | 说明与返回首页 |

## 2.1 交付状态统计

统计口径（只数 §2 的 33 行）：面板可见 3 页；页面会话 14 个（其中首页、话题详情、我的消息 3 页同时有面板）；仅接口无页面 9 页；未实现 10 页；明确不做 3 项；不适用 1 项。同一页可同时属于两类（例如「明确不做」的通用运营台页另有 4 个具体资源页会话），因此各项相加不必等于 33。§2.2 另列了一条不在本清单内的运营台操作日志页；面板侧的「规划中」是另一条轴，见 [页面设计 §1](../experience/pages/)。

## 2.2 明确不做与不适用

| 项 | 决定 | 理由 | 依据 |
| --- | --- | --- | --- |
| 发布话题的页面会话（`compose`） | 不登记 | 页面正文是 Markdown，承载不了输入表单；登记占位页只会在会话列表里留下死胡同。发布改由会话调用接口完成 | `plugins/forum-app/src/pages.ts` 的 `UNREGISTERED_EXPLICITLY`；[重构实施方案 §8.21](../refactor-plan/) |
| 安装引导页 | 不做页面 | 安装发生在任何会话存在之前，因此不可能是页面会话；界面再设计也标注「不属本界面（独立站点页）」 | `plugins/forum-app/src/catalog.ts` 的模块注释；[页面设计 §1](../experience/pages/) |
| 运营台操作日志独立页 | 不做页面 | 假设 AS-07：不单列页面，仅提供接口 | [校验记录 AS-07](../review/) |
| `/dashboard/<resource>` 通用页 | 不做通用页，改具体页 | 每一页要挂自己的说明、权限码与设计章节追溯，只有静态页面键做得到；站点设置是表单而不是表格，交给客户端渲染 | `plugins/forum-app/src/catalog.ts`、`plugins/forum-app/src/pages.ts` |
| 本文件 §3–§6 的 URL 状态 / 持久化 / 转场 | 不适用于本宿主 | 宿主没有站点路由与浏览器历史；面板状态在内存里，页面会话只读 `:id` 与 `?q=` | 见各节「本宿主适用性」 |
| NotFoundPage | 不适用 | 未匹配路径由宿主处理，论坛不拥有路由 | — |

**「不做页面」不等于「不做能力」**：发布、安装、点赞收藏、账号修改等能力都在接口层，缺的只是那种「人点进去填表」的页面。

## 2.3 已知实现偏差

注册与打开是确定的；逐页的读取正确性尚未全部验收。当前已知四处偏差，修一处删一条：

| 现象 | 事实 | 位置 |
| --- | --- | --- |
| `favorites` 页显示的是话题目录 | `renderFavorites` 调的是 `face.catalog({})`，没有收藏读取面 | `plugins/forum-app/src/pages-member.tsx` |
| `messages` 页按页面会话编号查收件箱 | 把 `agent.session.id` 当成员编号传进去，与论坛成员编号（`u_…`）未对齐 | 同上 |
| `tasks` 页不读数据 | 正文是写死的说明文字 | `plugins/forum-app/src/pages-extended.tsx` |
| `home` 正文给出两个错误 URL | 写的是 `/apps/forum/messages`、`/apps/forum/favorites`，实际注册为 `/apps/forum/user/messages`、`/apps/forum/user/favorites` | `plugins/forum-app/src/pages-browse.tsx` |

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

**本宿主适用性**：本表只描述「站点自带路由」形态。面板把排序、板块、打开的话题放在内存状态里（不写 URL、不产生历史记录）；页面会话只从 URL 读取 `:id` 与 `?q=`，不写回。

## 4. Persistence

| 内容 | 存放 | 有效期 | 清理时机 |
| --- | --- | --- | --- |
| 主题偏好 | 本地存储 | 长期 | 用户清除浏览器数据 |
| 语言偏好 | 本地存储 | 长期 | 同上 |
| 运营台侧栏展开状态 | 本地存储 | 长期 | 同上 |
| 发布中的草稿 | 本地存储 | 24 小时 | 发布成功或手动清空 |
| 未完成上传的附件编号 | 内存 | 页面生命周期 | 离开页面即丢弃（服务端附件仍保留待编辑） |

恢复优先级：URL 参数 > 本地持久化 > 默认值；登录态由服务端会话决定，不本地缓存。

**本宿主适用性**：面板不写本地持久化（主题与语言跟随宿主，不另存）；页面会话没有草稿、没有附件上传；发布页本身明确不做（见 §2.2）。本节保留为站点形态的契约，不表示已实现。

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

**本宿主适用性**：面板已实现加载、空、失败与局部失败（正文成功而回复失败不整页失败）；未登录时写操作替换为提示，而不是跳转登录页（论坛没有登录页，见 §2）。页面会话无法展示可点按的状态，失败的读取以带原因的文本作为后续消息送达。编辑页、成员中心与安装页无对应界面，其状态行不适用。

## 6. Transitions

- 路由切换使用淡入，时长取 `base`；进入弹层使用 `slow`。刷新与前进后退可重放转场，但转场不修改 URL、不重复请求。
- 视觉位置恢复优先于进场动画：从列表进入详情再返回时，先恢复滚动位置，再播放淡入。
- 提交成功后跳转：新内容进入详情；待审核内容进入个人中心并提示审核中；运营台保存后留在当前页并重新取数。
- 未登录拦截：跳转登录页并携带 `redirect`，登录成功后回跳，不产生额外历史记录。

**本宿主适用性**：宿主没有浏览器历史，面板的「列表 → 详情 → 返回」是内存态切换，已加载内容保留但滚动位置恢复未实现；页面会话是一次性渲染，不存在转场。未登录拦截改为「写操作替换为提示」，因为论坛没有登录页。本节保留为站点形态的契约。
