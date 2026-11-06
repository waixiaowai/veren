---
title: 业务组件
description: 绑定接口与状态的组件清单、数据映射与竞态处理。
sidebar:
  order: 3
lastUpdated: 2026-11-05
---

## 1. Scope

业务组件组合基础与复合组件，绑定接口、处理加载与失败、承接用户操作。每个组件必须写清：使用哪些接口、字段如何映射、有哪些状态、重复操作与竞态如何处理。

## 2. Inventory

| 组件 | 用途 | 使用接口 |
| --- | --- | --- |
| SignInForm | 密码、短信与第三方登录 | `POST /api/login/signin`、`/login_sms_code`、`/login_sms`、第三方配置与提交接口 |
| SignUpForm | 邮箱注册 | `POST /api/login/signup` |
| PasswordResetForms | 发送重置邮件与重置 | `POST /api/login/send_reset_password_email`、`/reset_password` |
| CaptchaField | 验证码获取与校验 | `GET /api/captcha/request`、`/request_angle` |
| TopicCreateForm | 发布话题、动态与问答 | `GET /api/topic/categories`、`POST /api/upload`、`POST /api/attachment/upload`、`POST /api/topic/create` |
| TopicEditForm | 编辑话题 | `GET /api/topic/edit/:id`、`POST /api/topic/edit/:id` |
| TopicDetailClientPage | 详情页交互编排 | `GET /api/topic/:id`、`/topic/recentlikes/:id`、`/topic/hide_content`、点赞与收藏、删除 |
| TopicLikeButton | 点赞切换 | `POST /api/like/like`、`/unlike` |
| TopicVoteCard | 投票展示与投递 | `GET /api/vote/:id`、`POST /api/vote/cast` |
| TopicAttachments | 附件列表与下载 | `GET /api/attachment/download/:id` |
| TopicHideContent | 回复可见内容 | `GET /api/topic/hide_content` |
| TopicManageMenu | 作者与管理员操作菜单 | 编辑、删除、推荐、置顶、采纳、改判 |
| CommentSection | 评论树、多级回复与采纳 | `GET /api/topic/:id`（整楼评论树）、`GET /api/comment/comments`、`/replies`、`POST /api/comment/create`、采纳接口、删除 |
| TextEditor | 轻量文本编辑与图片粘贴 | `POST /api/upload` |
| ArticleForm | 文章发布与编辑 | `POST /api/article/create`、`/edit/:id`、`POST /api/upload` |
| ArticleDetailClientPage | 文章详情交互 | `GET /api/article/:id`、点赞、收藏、评论 |
| TaskWidgets | 任务卡与签到卡 | `GET /api/task/tasks`、`/task/groups`、`GET/POST /api/checkin/checkin`、`/checkin/rank` |
| UserProfileClientPage | 成员主页与关注 | `GET /api/user/:id`、`/topic/user_topics`、`/fans/is_followed`、关注与取关 |
| AccountSettings | 账号与资料设置 | 资料、用户名、邮箱、密码、第三方绑定相关接口 |
| SearchResultLists | 三类检索结果 | `GET /api/search/topic`、`/article`、`/user` |
| ReportDialog | 举报提交 | `POST /api/user-report/submit` |
| DashboardOverview | 运营台概览 | `GET /api/admin/common/overview` |
| DashboardDataPage | 运营台通用 CRUD 页 | `/api/admin/<resource>/{list,create,update,delete}` 与详情 |
| InstallWizard | 安装引导 | `GET /api/install/status`、`POST /api/install/test_db_connection`、`/install` |

## 3. Data And State Contracts

### 3.1 TopicCreateForm

```tsx
interface TopicCreateFormProps {
  categories: CategoryOption[];
  modules: { tweet: boolean; topic: boolean; qa: boolean };
  qaBounty: { enabled: boolean; required: boolean; min: number; max: number };
  attachment: { enabled: boolean; maxCount: number };
  currentUser: { id: string; score: number };
  onPublished: (outcome: { topicId: string; status: "published" | "pendingReview" }) => void;
}
```

字段映射：类型 → 发布接口 `type`；节点 → `categoryId`；标题与正文 → `title`、`content`；标签 → `tags`；图片 → `imageList`；附件 → `attachmentIds`；悬赏 → `bountyScore`；投票 → `vote`；验证码 → `captchaId`、`captchaCode`、`captchaProtocol`。

状态：加载节点、无节点（禁用提交并提示联系管理员）、表单校验失败（就地提示）、提交中（禁用重复提交）、待审核（成功但提示审核中）、失败（保留草稿与已上传附件，提示重试）。

规则：切换类型时清空不适用的字段并重建校验；附件先上传后提交，提交失败不回滚已上传附件；提交按钮在有未完成上传时禁用。

### 3.2 CommentSection

```tsx
interface CommentSectionProps {
  entityType: "topic" | "article";
  entityId: string;
  currentUser: { id: string; roles: string[] } | null;
  canModerate: boolean;
  acceptedCommentId?: number;
  onAcceptedChange: (commentId: number) => void;
}
```

状态：首屏加载（骨架）、空（引导发表第一条）、失败（重试保留已加载页）、提交中、提交失败（保留输入内容）、无权限（回复框替换为登录引导）、已采纳切换。

竞态：以请求序号判定最新响应，旧响应到达时丢弃；切换采纳后本地状态先行更新，失败回滚并提示。

### 3.3 DashboardDataPage

```tsx
interface DashboardDataPageProps {
  resource: string;                       // 例如 topic、user、badge
  columns: ColumnDefinition[];
  filters: FilterDefinition[];
  permissions: { view: string; create?: string; update?: string; remove?: string };
  detail?: React.ComponentType<{ id: number }>;
}
```

行为：列表按当前筛选与分页请求；删除前弹确认并写明对象；保存后重取当前页；筛选变化重置到第一页；无权限时按钮不可见且直接访问路由显示无权限页。

竞态：每次查询带序号，旧响应到达时丢弃；保存与删除期间禁用对应行操作。

### 3.4 TaskWidgets

```tsx
interface TaskCardProps {
  taskId: number;
  title: string;
  description: string;
  progress: { eventCount: number; finishCount: number; maxFinishCount: number };
  reward: { score: number; exp: number; badgeTitle?: string };
  actionUrl: string;
  completed: boolean;
}
```

状态：未登录（进度区显示登录引导）、可完成（按钮跳转 `actionUrl`）、已完成（置灰并标注本期已完成）、签到卡（已签到显示连续天数）。

## 4. Feedback And Errors

- 提交成功使用轻提示并给出下一步入口；失败就地展示服务端文案，保留用户输入。
- 未登录（1）跳转登录并携带回跳地址；无权限（2）展示无权限说明；禁言（1001）与观察期（1003）在表单顶部持续提示，不重复弹窗。
- 所有可重复点击的操作在提交中禁用；网络失败允许重试，重试不重复创建内容。
