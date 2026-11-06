# Postiz 设计方案 → 实现契约摘要（design-contract）

> 来源：`deepseek\gitroomhq\postiz-app\design\`（设计稿 lastUpdated 2026-11-05）。
> 性质：给 ORM 建模与编码直接照抄的**契约摘要**，不是原文复述；凡设计文档未给出的取值/规则，本文件标注 **「设计未定义：需决策」**。
> 全文通用约定（data.md §1）：主键为不透明字符串；时间一律 UTC 存储精确到毫秒（排期时刻精度到分钟）；软删除用 `deletedAt`；金额=最小货币单位整数；令牌/密钥类字段永不出现在任何接口响应中。

---

## 0. 总体架构铁律（写代码前先记住的 8 条）

1. **四段式**：入口端（工作台/扩展/CLI/智能体）→ 服务段（authoring/scheduling/workspace/media/assistant/automation，只做同步判定与落库）→ 执行段（delivery 是**唯一**对外投递通道 + channel + notification）→ 状态段（发布库=事实来源；工作流引擎只存进度与计时器，可重建）。
2. **依赖方向单向向下**，禁止反向与环：authoring/automation/assistant → scheduling → delivery → channel → 平台。任何模块不得绕过 delivery 调平台。
3. **核心域 = authoring、scheduling、delivery、channel**（外围 7 个可关闭降级，主链路「写、排、发」不依赖它们）。
4. **先落库、后启动作业**；作业号由内容根标识派生（`post_<rootPostId>`）；登记失败不回滚，交给每小时补偿扫描。
5. **补偿只做加法和状态纠正**，不删除已发布内容；删帖只能由作者操作。
6. **内容组的结构与状态**由 authoring+scheduling 共同定义，但**写入权只属 scheduling**；渠道能力与令牌只属 channel。
7. 平台差异**只存在于适配器**（能力声明 + 统一契约），通用代码禁止按平台分支。
8. 模块级硬约束：authoring 的**服务端复核是唯一准入**；scheduling 的**时刻一律 UTC 存储**；delivery 的**不可判定是否已发出的超时必须按「结果未确认」处理，绝不自动重试**；channel 的**令牌失效前置为可提示状态**，发布时不静默降级。

---

## 1. 核心实体全表（ORM 建模直接用）

外键命名约定：跨表引用使用 `<目标表名小写>Id`（如 `organizationId`）。机密字段（标 ⚠）仅服务端可读，任何列表/详情响应不得返回。

### 1.1 Organization（组织）

| 项 | 值 |
| --- | --- |
| 归属/可写方 | 自身持有；workspace 所有权限判定的落点 |
| 唯一约束 | `id` PK；`apiKey` 高熵（生成即全局唯一） |
| 关系 | 1:N UserOrganization、Integration、Post、Media、Webhook、AutoPost、Comments、Errors；1:0..1 Subscription |
| 派生 | 主体确定顺序（permissions.md §1）：请求显式指定组织 → 有订阅的组织 → 用户的第一个组织 |

字段：`id`(PK)｜`name` 1–120｜`apiKey` ⚠ 接口密钥，首次访问生成｜`paymentId` ⚠ 外部计费标识｜`allowTrial` bool 默认 false｜`shortlink` enum `ask`/`yes`/`no` 默认 ask｜`createdAt`｜`deletedAt`。

### 1.2 User（用户）

| 项 | 值 |
| --- | --- |
| 归属/可写方 | 身份模块；workspace 写邮件偏好 |
| 唯一约束 | **(email, providerName) 联合唯一**（同一登录源一个邮箱） |
| 关系 | 1:N UserOrganization |

字段：`id`(PK)｜`email`｜`providerName` enum `LOCAL/GITHUB/GOOGLE/APPLE/FARCASTER/WALLET/GENERIC`｜`timezone` **分钟偏移** -720..840（注意：不是 IANA 串）｜`timezoneName`（IANA 名，可空，夏令时换算依据）｜`activated` bool｜`isSuperAdmin` bool（仅服务端可判）｜`lastReadNotifications` UTC（未读计数基准）｜`sendSuccessEmails`/`sendFailureEmails` bool 默认 true｜`deletedAt`。
**状态字段**：`activated`（false→请先激活 `ACCOUNT_INACTIVE`）、`isSuperAdmin`（平台运营身份证）。

### 1.3 UserOrganization（成员关系）

| 项 | 值 |
| --- | --- |
| 归属/可写方 | workspace |
| 唯一约束 | **(userId, organizationId) 联合唯一**；重复邀请该邮箱→409 `MEMBER_ALREADY_EXISTS` |
| 关系 | FK `userId`→User；FK `organizationId`→Organization |

字段：`userId`｜`organizationId`｜`role` enum `SUPERADMIN/ADMIN/USER` 默认 USER｜`disabled` bool 默认 false。
**状态字段**：`role`（三档角色）、`disabled`（停用而不删除；重新启用前不能访问）。

### 1.4 Integration（渠道连接）

| 项 | 值 |
| --- | --- |
| 归属/可写方 | channel **独占写权**（delivery 只读） |
| 唯一约束 | **(organizationId, internalId) 联合唯一**＝同一组织同一平台账号只留一条记录；重复连接走更新不新建 |
| 关系 | FK `organizationId`→Organization；1:N Post；1:N Plug；M:N Webhook（绑定表见 1.13 注）；N:1 customerId→客户分组 |

字段：`id`(PK)｜`organizationId`｜`internalId` 平台侧账号标识｜`providerIdentifier` 已注册渠道标识，小写连字符｜`name` 平台展示名｜`customName` 0–80｜`picture` URL｜`token` ⚠｜`refreshToken` ⚠ 可空｜`tokenExpiration` UTC 可空（**空=永久令牌，无续期**）｜`disabled` bool｜`refreshNeeded` bool｜`inBetweenSteps` bool（授权进行中）｜`postingTimes` JSON 数组，元素 `{time: 0..1439}`（分钟偏移），默认三个时隙｜`additionalSettings` JSON 数组｜`customInstanceDetails` ⚠ 加密 JSON（自建实例）｜`rootInternalId` 平台父账号（企业主体关联）｜`customerId` 客户分组引用｜`createdAt`｜`deletedAt`。
**状态字段**：布尔三元组 `disabled`/`refreshNeeded`/`inBetweenSteps` + 生命段 `CONNECTING/ACTIVE/FAILED`，设备上等价于状态机（见 §2.2）。枚举状态机映射：`CONNECTING`→inBetweenSteps=true；`ACTIVE`→布尔全 false 且有令牌；`REFRESH_NEEDED`→refreshNeeded=true；`DISABLED`→disabled=true；`FAILED`（连接失败）、`DISCONNECTED`（deletedAt 非空）。若 ORM 用显式 state 列需同步维护这组布尔（**设计未定义：是否加冗余 state 列，需决策**）。

### 1.5 Post（内容项；发布库核心表）

| 项 | 值 |
| --- | --- |
| 归属/可写方 | 结构与状态：scheduling 独占；authoring 经 scheduling 写入；delivery **只写结果字段**（state、releaseId、releaseURL、error） |
| 唯一约束/幂等键 | `id` PK。组约束：同一 `group` 下**每渠道一条根记录**（`parentPostId` 为空）→ 唯一索引建议 `(group, integrationId) WHERE parentPostId IS NULL`（**设计未定义是否显式建索引：需决策**）。幂等键：作业号=`post_<rootPostId>` |
| 关系 | FK `organizationId`→Organization；FK `integrationId`→Integration；FK `parentPostId`→Post 自引用（转发链父项/重复链父项）；FK `batchId` 批量创建分组（自由标识，非实体）；媒体引用 `image[]` 内嵌元素 `{path,thumbnail?,alt?}` 按 **Media.path** 关联（不是 mediaId，见 media.md MediaRef） |

字段：`id`(PK)｜`state`｜`publishDate` UTC｜`organizationId`｜`integrationId`｜`content`（已按渠道改写，可为空字符串）｜`settings` JSON 含判别字段 `__type`｜`image` JSON 数组媒体引用｜`group` 组内一致｜`batchId`｜`parentPostId`｜`delay` 非负整数分钟｜`intervalInDays` 正整数天（空=不重复）｜`releaseId` 平台帖子标识｜`releaseURL` https｜`error` 0–500 最近一次失败原因（与 Errors 表区别：此处只留最近一条）｜`creationMethod` enum `UNKNOWN/WEB/MCP/API/AUTOPOST/CLI`｜`approvedSubmitForOrder` enum `NO/WAITING_CONFIRMATION/YES`（审批状态，workspace 审批流）｜`createdAt`｜`deletedAt`。
**状态字段**：`state` ∈ `QUEUE/PUBLISHED/ERROR/DRAFT`（默认 QUEUE，状态机见 §2.1）；`approvedSubmitForOrder` ∈ `NO/WAITING_CONFIRMATION/YES`。

### 1.6 Comments（内容评论）

| 项 | 值 |
| --- | --- |
| 唯一约束 | `id` PK |
| 关系 | FK `postId`→Post；FK `organizationId`→Organization；FK `userId`→User 可空（外部访客为空，用 `displayName`）；FK `parentId`→Comments 自引用（回复） |

字段：`id`｜`postId`｜`organizationId`｜`userId`｜`displayName` 0–80｜`content` 1–2000｜`parentId`｜`anchorStart`/`anchorEnd`（0 起字符偏移，锚点评论）｜`anchorQuote` 0–200｜`resolvedAt`｜`deletedAt`。
规则：正文被改写导致锚点失配→保留评论但标记锚点失效（锚点用 start/end/quote 三元组重校）。

### 1.7 Media（媒体）

| 项 | 值 |
| --- | --- |
| 归属/可写方 | media 独占；记录先于对象可引用，删除先删引用 |
| 唯一约束 | `id` PK；**跨组织不可见不可引用**（每条查询强制 organizationId） |
| 关系 | FK `organizationId`；被 Post.image[].path 按 path 引用 |

字段：`id`｜`organizationId`｜`name` 1–200｜`path` 存储内相对路径｜`thumbnail` 可空｜`type` `image/video`｜`fileSize` 字节｜`alt` 0–200｜`status` `processing/ready/error`｜`processingError` 0–300｜`deletedAt`。
**状态字段**：`status` 三态（processing 不进投递，ready 才可被投递；processing 可入草稿）。
⚠ 注：automation/媒体「同一地址导入按内容指纹复用」的 **fingerprint 字段在 data.md 未定义——设计未定义：需决策**（需加内容指纹列才能实现该幂等）。

### 1.8 Errors（失败记录，追加写）

| 项 | 值 |
| --- | --- |
| 归属/可写方 | delivery/delivery 分类结果写 |
| 特性 | **只追加，不更新不删除**；`Post.error` 只保留最近一条，全历史在 Errors 表 |

字段：`id`｜`organizationId`｜`postId`→Post｜`platform` 渠道标识｜`message` 0–500 **已包装**的原因（不暴露平台原文给用户）｜`body` JSON 字符串平台原文，仅排查视图可见｜`createdAt`。

### 1.9 AutoPost（订阅源自动发布规则）

| 项 | 值 |
| --- | --- |
| 唯一约束 | `id` PK |
| 关系 | FK `organizationId`；`integrations` 为 JSON 数组存渠道标识（弱引用） |

字段：`id`｜`organizationId`｜`title` 1–120｜`url` https 订阅源｜`lastUrl` 最近处理的条目标识（**去重游标**，默认空串）｜`integrations` JSON 数组｜`onSlot` 用推荐时隙｜`syncLast` 仅发布新增｜`addPicture` 自动配图｜`generateContent` 模型改写｜`active`｜`deletedAt`。
幂等键：**条目标识**（automation.md 的 seen 记录 = `lastUrl` + 按条目已见标记；**「已见条目」存储实体在 data.md 未定义——设计未定义：需决策**，automation.md 要求「提交成功后才标记」）。

### 1.10 Webhooks（Webhook 端点）

| 项 | 值 |
| --- | --- |
| 唯一约束 | `id` PK |
| 关系 | FK `organizationId`；与渠道 **M:N 绑定**——只有绑定关系存在才投递；**绑定关系实体在 data.md 未定义——设计未定义：需决策**（需一张 WebhookIntegration 绑定表） |

字段：`id`｜`organizationId`｜`name` 1–80｜`url` `https`、**禁止内网地址**（保存时校验，拒绝→`WEBHOOK_TARGET_DENIED`）｜`deletedAt`。

### 1.11 Subscription（订阅，1 组织 0..1 条）

| 项 | 值 |
| --- | --- |
| 唯一约束 | **`organizationId` 唯一**（一组织一订阅） |
| 关系 | FK `organizationId`→Organization |
| 可写方 | billing（计费回调必须幂等且绝不抛异常） |

字段：`organizationId`｜`subscriptionTier` enum `STANDARD/TEAM/PRO/ULTIMATE`（**注意：枚举无 FREE，无订阅回落免费档**）｜`provider` `stripe/revenuecat 等`｜`identifier` 外部订阅标识｜`period` enum `MONTHLY/YEARLY`｜`totalChannels` 渠道配额快照｜`isLifetime`｜`cancelAt`｜`deletedAt`。
配额档位：Tier 五档 `FREE/STANDARD/TEAM/PRO/ULTIMATE`；Section 七个判定分区 `channel/posts_per_month/team_members/webhooks/ai/community_features/import_from_channels/admin`（注意 PlanLimits 接口里的 booleans：`teamMembers/webhooks/ai/autoPost/publicApi`）。数值表 billing.md 未给数字——**各档具体数字：设计未定义：需决策**（只给了判定语义与档位名）。

### 1.12 ThirdParty（第三方凭据）

| 项 | 值 |
| --- | --- |
| 唯一约束 | **(organizationId, identifier) 联合唯一** |
| 关系 | FK `organizationId` |

字段：`organizationId`｜`identifier` 提供方标识｜`internalId` 提供方侧账号｜`apiKey` ⚠｜`deletedAt`。

### 1.13 客户分组 CustomerGroup

workspace 能力（「渠道可归入客户分组」）与 Integration.customerId 引用了它，但 **data.md 未定义该实体字段——设计未定义：需决策**（建议补一张 Organization 下含 id/name 的表；分组只是组织内视图维度，**不是**权限边界）。
同类缺口：Webhook↔Integration 多对多绑定表（见 1.10）、automation 的「已见条目」表（见 1.9）、通知 Notification 表（notification.md 有契约 `Notification { id, organizationId, kind, title, body, link?, createdAtUtc }`，data.md **未列**——建议建模为 `notification`: FK organizationId；`kind` enum `published/failed/reconnect_required/digest/streak`）。
签名 Signature、模板集 Set、标签 Tag：api.md 有端点（`/api/signatures`、`/api/sets`、`/api/posts/tags`），data.md **未定义字段——设计未定义：需决策**；唯一已知约束：标签名同一组织内不强制唯一。
API 密钥轮换历史、OAuthApp（受权应用 `pos_` 前缀令牌）、授权一次性状态（AuthorizationGrant）：契约见 §4.4/模块契约，持久化实体 data.md 未列——**需决策**（授权状态须服务端暂存并含过期与组织绑定字段）。

### 1.14 非持久化数据（不建表）

| 数据 | 产生方式 | 可用性边界 |
| --- | --- | --- |
| 渠道指标序列 / 单帖指标序列 | 请求时从平台拉取并由适配器翻译 | 平台不可用→空序列（不报错） |
| 时隙建议 | 依渠道 postingTimes 与当日已排数量计算 | 一年内无空档→回退次日首个时隙 |
| 未读计数 | 组织 + `user.lastReadNotifications` 计算 | 阅读后立即变化 |
| 计费预览 | 支付方试算接口 | 失败→回退为当前档位描述 |

---

## 2. 状态机表（states.md 全量）

### 2.1 内容（Post）状态机：四态 `DRAFT / QUEUE / PUBLISHED / ERROR`

合法转移（from → 动作 → to，触发条件与副作用）：

| from | 动作 | 执行者 | 判定条件 | to | 副作用 |
| --- | --- | --- | --- | --- | --- |
| 无 | 保存草稿 | 作者 | 内容非空 | DRAFT | **不登记作业** |
| 无 | 创建并排期 | 作者/接口 | 四项复核通过且配额允许 | QUEUE | 写时刻，登记作业 |
| 无 | 立即发布 | 作者/接口 | 复核通过且渠道可用 | QUEUE | 时刻=当前，登记作业 |
| DRAFT | 排期 | 作者 | 时刻合法且复核通过 | QUEUE | 登记作业 |
| DRAFT | 删除 | 作者 | 软删除 | 无 | 无作业可撤销 |
| QUEUE | 改期（action=`update`） | 作者/接口 | 未发布 | QUEUE | **只改时刻，不重建作业** |
| QUEUE | 改期并重新入队（action=`schedule`） | 作者/接口 | 未发布或显式重发 | QUEUE | 终止旧作业，以**同一作业号**重建 |
| QUEUE | 投递成功 | 发布执行 | 平台返回已发布 | PUBLISHED | 写 releaseId/releaseURL，发事件 |
| QUEUE | 投递失败或未确认 | 发布执行 | 分类为停止/拒绝/未知 | ERROR | 写失败原因，发通知 |
| QUEUE | 渠道停用或需重连 | 发布执行 | 渠道状态非可用 | ERROR | **不发起投递** |
| ERROR | 重新排期 | 作者 | 时刻合法且渠道已修复 | QUEUE | 重建作业并清空失败原因 |
| ERROR | 删除 | 作者 | 软删除 | 无 | — |
| PUBLISHED | 显式重发 | 作者/接口 | 请求带 `republish:=true` | QUEUE | 新作业，历史平台内容保留 |
| PUBLISHED | 归档 | 系统 | 超过保留期 | 无 | 仅标记删除，平台内容不动 |

非法转移及其拒绝码（**必须由状态校验层硬拦**）：

| 起点 | 尝试动作 | 拒绝原因 | 错误码 | HTTP |
| --- | --- | --- | --- | --- |
| PUBLISHED | 改期但未声明重发 | 会导致重复发布 | `ALREADY_PUBLISHED` | 403 |
| PUBLISHED | 直接再次创建同一内容组 | 同上 | `ALREADY_PUBLISHED` | 403 |
| ERROR | 只改渠道设置 | 需先重新排期 | `VALIDATION_FAILED` | 422 |
| DRAFT | 投递 | 草稿不进发布链 | `VALIDATION_FAILED` | 422 |
| 任意 | 修改其他组织的内容 | 越权 | `CROSS_ORG_DENIED` | 404 |

附加不变式（delivery 的判定顺序为保证）：作业运行中改期不重置状态；队列后改期（update）不打断正在计时的作业；每条队列路径的出口必须落到 PUBLISHED/ERROR/未确认，**绝不留在 QUEUE**（否则补偿扫描会把已可能发出的内容再发一次）。

### 2.2 渠道（Integration）状态机：六种状态

状态集：`CONNECTING / ACTIVE / REFRESH_NEEDED / DISABLED / FAILED / DISCONNECTED`（与 1.4 的布尔映射对应）。

合法转移：

| from | 动作 | 执行者 | to | 副作用 |
| --- | --- | --- | --- | --- |
| 无 | 发起授权 | 管理员（未超渠道配额） | CONNECTING | 生成一次性状态令牌 |
| CONNECTING | 回调换取令牌成功 | 渠道接入（状态有效且范围齐全） | ACTIVE | 写令牌，启动续期作业 |
| CONNECTING | 用户拒绝或换取失败 | 渠道接入 | FAILED | 记录原因，不写令牌 |
| ACTIVE | 定时刷新成功 | 渠道接入（过期时刻到达） | ACTIVE | 覆盖令牌与过期时刻 |
| ACTIVE | 刷新被拒 | 渠道接入（平台返回未授权） | REFRESH_NEEDED | 通知管理员，**阻断投递** |
| REFRESH_NEEDED | 重新授权 | 管理员 | ACTIVE | 同一渠道记录更新令牌（迁移原地完成） |
| ACTIVE | 停用 | 管理员 | DISABLED | 阻断投递 |
| DISABLED | 启用 | 管理员（**令牌未过期**才可） | ACTIVE | 恢复投递 |
| ACTIVE/DISABLED/REFRESH_NEEDED | 解除连接 | 管理员（二次确认） | DISCONNECTED | 软删除，保留历史内容 |
| 任意非终态 | 删除账号或组织 | 系统（级联软删除） | DISCONNECTED | 停止续期作业 |

非法转移：

| 起点 | 尝试动作 | 拒绝原因 | 错误码 | HTTP |
| --- | --- | --- | --- | --- |
| FAILED | 直接投递 | 无有效令牌 | `RECONNECT_REQUIRED` | 403 |
| REFRESH_NEEDED | 直接投递 | 授权已失效 | `RECONNECT_REQUIRED` | 403 |
| DISABLED | 直接投递 | 用户已停用 | `CHANNEL_DISABLED` | 403 |
| DISCONNECTED | 继续使用既有令牌 | 渠道已解除 | `CHANNEL_NOT_FOUND` | 404 |
| CONNECTING | 复用同一状态再次回调 | 状态一次性 | `OAUTH_STATE_INVALID` | 400 |

附加：未激活组织不得新增渠道；渠道数受套餐上限（重新授权既有渠道不占额度）；`inBetweenSteps`＝授权进行中（半成品渠道不得被投递）。

### 2.3 发布作业生命周期（工作流引擎侧，非业务状态）

| 阶段 | 进入条件 | 可观测事实 | 退出方式 |
| --- | --- | --- | --- |
| 已登记 | 内容落库且状态 QUEUE | 作业号 `post_<rootPostId>` 存在（引擎冲突策略=**替换**，同名登记即替换最新） | 到点唤醒或改期终止 |
| 计时中 | 排期时刻未到 | 引擎计时器持久化（**进程重启不丢，从原时刻继续等待**） | 到点进入投递，或被终止 |
| 投递中 | 时刻到达 | 活动开始、心跳出现 | 成功/失败/超时 |
| 已结束 | 组内处理完毕 | 无运行中作业 | 补偿扫描不再命中 |

补偿扫描只处理两类偏差（每小时）：①已到点但无运行中作业（重建作业，不改动内容）；②已发布但缺平台链接（reconcile 按**只读**平台查询补齐 `releaseURL`）。重复内容处理见 §7。

### 2.4 媒体/成员等次级状态（非独立状态机）

- Media.status：`processing→ready|error`；error 仍可被草稿引用，不可投递（投递前校验 status=ready）。
- UserOrganization：`ACTIVE/DISABLED/INVITED` 三态（契约面）；持久布尔 `disabled`。
- 无其他持久状态机；审批状态 `approvedSubmitForOrder`（NO→WAITING_CONFIRMATION→YES）为自由三值，无转移约束——**设计未定义：非法转移与审批流的触发者：需决策**。

---

## 3. 错误码表（errors.md 全量：32 个码）

错误包络统一：`{ "statusCode": number, "code": string, "message": string, "details"?: object }`。
`message` 直接展示；`details` 按码携带机器可读补充（如 `rejections: Rejection[]`、`section: Section`）；平台原文只进 `details`/Errors.body，不进 message。
HTTP 映射依据 errors.md §4 + 各模块章；标「设计未定义」的行 HTTP 状态未在文档中出现，需在实现时决策（附建议值）。

| 码 | HTTP | 语义（触发条件） | 可重试 | 归属模块 |
| --- | --- | --- | --- | --- |
| AUTH_REQUIRED | 401 | 缺少或无法校验会话令牌 | 否 | 身份 |
| ACCOUNT_INACTIVE | 403（建议；设计未定义） | 账号未完成激活 | 否 | 身份 |
| FORBIDDEN_ROLE | 403 | 角色不满足动作门槛 | 否 | 组织协作 |
| CROSS_ORG_DENIED | 404 | 资源不属于活动组织（对外表现=不存在，防探测） | 否 | 组织协作 |
| ORG_REQUIRED | 400（建议；设计未定义） | 无可用的活动组织 | 否 | 组织协作 |
| MEMBER_ALREADY_EXISTS | 409 | 同一邮箱已在组织中 | 否 | 组织协作 |
| INVITE_INVALID | 400/410（建议 400；设计未定义） | 邀请标识过期或已使用 | 否 | 组织协作 |
| POST_NOT_FOUND | 404 | 内容标识不存在或不属于本组织 | 否 | 内容撰写 |
| CHANNEL_NOT_FOUND | 404 | 渠道标识不存在或已删除 | 否 | 渠道接入 |
| ALREADY_PUBLISHED | 403 | 已发布内容未显式声明重发 | 否 | 内容撰写 |
| VALIDATION_FAILED | 422（复核未通过时）/400（请求格式或参数语义错误时） | 存在任一拒绝项；details.rejections[] | 否 | 内容撰写 |
| EMPTY_CONTENT | 422 | 正文与媒体同时为空 | 否 | 内容撰写 |
| TOO_LONG | 422 | 正文长度大于渠道声明上限 | 否 | 内容撰写 |
| SETTINGS_INVALID | 422 | 渠道设置模式校验失败 | 否 | 内容撰写 |
| MEDIA_INVALID | 422 | 媒体数量/格式/尺寸不满足渠道规则 | 否 | 渠道接入 |
| MEDIA_STORE_FAILED | 503 | 对象写入失败 | 是 | 媒体治理 |
| MEDIA_PROCESS_FAILED | 500/503（设计未定义，建议 503） | 转码超时或失败 | 是 | 媒体治理 |
| QUOTA_EXCEEDED | 402 | 配额判定失败，details.section 指明分区 | 否 | 订阅配额 |
| RATE_LIMITED | 429 | 超过每小时公开接口上限（默认 90 次/小时/组织） | 是 | 接口层 |
| OAUTH_STATE_INVALID | 400 | 授权状态过期、复用或跨组织 | 否 | 渠道接入 |
| OAUTH_SCOPE_MISSING | 403（建议；设计未定义） | 平台未授予必需范围 | 否 | 渠道接入 |
| TOKEN_REFRESH_FAILED | 条件（刷新流程内部用；对外表现折射为 RECONNECT_REQUIRED/403；设计未定义对外映射：需决策） | 刷新被拒或网络失败 | 条件 | 渠道接入 |
| CHANNEL_DISABLED | 403 | 投递时渠道为停用状态 | 否 | 渠道接入 |
| RECONNECT_REQUIRED | 403 | 渠道被平台撤回授权/需重连 | 否 | 渠道接入 |
| PLATFORM_REJECTED | 非接口码（作业内部）；落失败原因（设计未定义对外 HTTP：需决策） | 平台明确返回业务错误 | 否 | 发布执行 |
| UNCONFIRMED_OUTCOME | 非接口码（作业落失败原因；设计未定义：需决策） | 超时且无法判定是否已发出 | 否 | 发布执行 |
| WORKFLOW_START_FAILED | 非异常：排期接口 200 且 `workflowStarted:false` | 引擎不可用或登记异常 | 是（补偿扫描） | 排期编组 |
| PENDING_UNRESOLVED | 非接口码（异步查询预算耗尽时的失败原因；设计未定义：需决策） | 状态查询超预算仍为处理中 | 否 | 发布执行 |
| BILLING_EVENT_FAILED | 计费回调端点**恒 200**（绝不抛给支付方；失败记日志） | 回调解析或写入异常 | 是 | 订阅配额 |
| WEBHOOK_TARGET_DENIED | 400（建议；设计未定义） | 目标解析到内网或非法协议 | 否 | 自动化集成 |
| AI_QUOTA_EXCEEDED | 402（建议）/或流内 `error` 事件（_generation 场景设计上走事件而非状态码：需决策） | 生成计数达到上限 | 否 | 智能生成 |
| GENERATION_FAILED | 503 | 模型返回错误或超时（流内 error 事件收尾） | 是 | 智能生成 |

文案铁律（errors.md §5，实现时进文案表）：①发生什么+为什么+下一步三要素齐全；②按钮用具体动作词，禁「确定」；③平台原因进文案前剥离内部标识与链接；④「结果未确认」文案**不得引导直接重发**，必须先核对；⑤同一码全站同一措辞。

发布失败五分类（errors.md §3，delivery 分类器唯一依据）：

| 分类 | 判定依据 | 再投递 | 落定 |
| --- | --- | --- | --- |
| 可重试 | 令牌已成功刷新，或活动从未开始（无心跳） | 是，仅一次 | 不落定继续尝试 |
| 停止 | 令牌无法刷新或渠道不可用 | 否 | 失败 |
| 平台拒绝 | 平台返回业务错误 | 否 | 失败 |
| 结果未知 | 超时但活动已开始；查询预算耗尽 | 否 | 失败 |
| 未知异常 | 其余错误 | 否 | 失败 |

---

## 4. 核心域行为契约（函数级语义）

### 4.1 authoring（内容撰写）

**职责边界**：作者按下提交 → 内容组落库拿到根标识为止。不决定时刻、不调平台、不持有媒体对象。

**能力清单**：多渠道路由（每渠道独立改写/媒体/设置）；三种编辑器方言 `plain/rich/markdown`；四项服务端复核（设置字段、媒体规则、字数上限、空内容）逐渠道返回拒绝原因；转发链（主帖后挂若干条，各带独立分钟延迟）；短链转换（组织偏好 ask/yes/no；platform.stripsLinks==true 的渠道一律不转，转换失败保留原链接不阻断）；提及补全（缓存，写入库保持纯文本标记）；签名（自动追加到正文尾部）；模板集展开；标签（组织内不强制唯一）；草稿（跳过时刻与大部分校验，仅查非空）；更新语义（未发布可只改设置不触碰时刻/状态）。

**业务规则**：
1. 组内每渠道项「正文或媒体」至少一项非空；
2. `draft` 意图只查非空；`schedule`/`now`/`update` 中 schedule/now 必须通过全部四项复核；
3. 字数上限由渠道能力声明给出，**同一渠道不同设置可得不同上限**（maxLength 是 settings 的函数）；
4. 已发布内容再次提交必须 `republish:=true`，否则拒绝 `ALREADY_PUBLISHED`(403)；
5. `update` 只改设置：不重置状态、不触碰作业。

**能力声明字段集（ChannelCapability，适配器实现、authoring 消费）**：

```ts
interface ChannelCapability {
  identifier: string;        // 渠道标识，如 x、linkedin-page
  name: string;
  dialect: 'plain' | 'rich' | 'markdown';
  acceptsComments: boolean;  // 是否支持转发链
  stripsLinks: boolean;      // 平台是否会剥离正文链接（true→不转短链）
  maxLength(settings: ChannelSettings): number;          // 字数上限随设置变化
  validateMedia(media: MediaRef[][], settings): Promise<string | true>;  // 媒体规则，true=通过
}
interface ChannelSettings { __type: string; /* 其余自定字段由各渠道 JSON 模式校验 */ }
```

校验规则序：`EMPTY_CONTENT`（正文与媒体同时空）→ `SETTINGS_INVALID`（设置按渠道 JSON 模式校验）→ `MEDIA_INVALID`（validateMedia）→ `TOO_LONG`（内容长度>maxLength(settings)）。拒绝项结构 `{ integrationId, providerName, code, field?, message }`。

**对外接口**：
- `validate(input): Promise<Rejection[]>` — **返回全部拒绝项**，不抛错（供界面逐渠道标注）。
- `submit(input): Promise<ContentGroupResult>` — 有拒绝项时抛 `DomainError('VALIDATION_FAILED',{rejections})` 接口包成 422；渠道不存在抛 404 `CHANNEL_NOT_FOUND`。返回 `{ group, rootPostIds[], state:'DRAFT'|'QUEUE' }`。
- `saveTemplate(name, input): Promise<{setId}>`。

提交顺序（照抄执行）：
1. `validateAll` 复核**先于任何写入**；intent≠draft 且有拒绝→抛 422，零写入；
2. 逐渠道取能力声明（缺→404）；逐 item 用 stripsLinks 剥链、或 shortLinks 时转短链（失败保留原链）；
3. 单事务内 upsert 整组：`group = channels[0].group || newGroupId()`；每渠道写根记录；`schedule`+非 republish 且首 item 已有 id 且库内 state=PUBLISHED→抛 403 `ALREADY_PUBLISHED`（带原 publishAt）；`publishAt`：intent=now 取 nowUtc，否则取入参；行数为 0→抛 `GROUP_WRITE_FAILED`（**该码未列入全局错误码表：设计未定义：需决策**）；
4. 事务提交后，intent∉{draft,update} 时 `scheduler.enqueue(rootPostIds[0], state)`；**登记失败只记日志，不回滚**（补偿扫描兜底）。

**幂等/防重发**：同组重复提交且渠道项携带已有 item id = 就地更新，不新建；根标识不变 → 作业号 `post_<rootId>` 不变，永不产生第二条作业。只改设置的更新用 intent=update。防重发唯一护栏=显式 `republish`。

**验收锚点**（本模块 A1–A6）：TOO_LONG 整体拒绝且日历无新增；纯图可发；就地更新行数与作业号不变；APE 拒绝给出原发布时刻；剥链与短链互斥成立；令牌缺失不影响仅改设置的 update。

### 4.2 scheduling（排期编组）

**职责边界**：内容组交给本模块，到库中出现 QUEUE 记录且作业登记完成为止。写入权独占（内容组结构与状态）。

**对外接口**：
- `suggestSlot(query{organizationId, integrationId?, fromUtc}): Promise<SlotSuggestion{ publishAt, integrationId?, basis:'configured'|'fallback' }>` — 规则见 §7。
- `schedule(request{organizationId, rootPostId, publishAt, action:'schedule'|'update', republish?}): Promise<ScheduleResult{ publishAt, state, workflowId, workflowStarted }>`.
- `cancel(organizationId, rootPostId): Promise<void>`。

schedule 顺序（照抄执行）：
1. 找根（查不到→404 `POST_NOT_FOUND`，**无权限访问也返回 404**，与 CROSS_ORG_DENIED 一致）；
2. action=`schedule` 且 state=PUBLISHED 且 !republish→403 `ALREADY_PUBLISHED`；
3. `normalizeUtc(publishAt)`，非法格式→422；
4. 新 state：action=`update`→原状态；否则 ROOT.state===DRAFT?QUEUE:原状态（即 schedule 把 DRAFT 提升 QUEUE）；
5. `applySchedule(org, group, {publishAt, state})` —— **整组改期**（同 group 各渠道行全改，这是日历拖拽语义）；
6. state≤DRAFT 或 action=update → 直接返回 `workflowStarted:false`（不动作业）；
7. 否则 `terminateByPostId(root.id)` **先终止旧作业**，再 `start(root)` 新作业（作业号=`post_<root.id>`，冲突即替换）；启动失败→告警 `WORKFLOW_START_FAILED`、返回 workflowStarted:false，**不抛错**。

幂等/恢复：作业号与根一一对应，重复登记由引擎替换，不并行等待；改期为过去时刻按立即发布处理仍只投一次；重复链内容误改回 QUEUE 且原发布时刻已过且超过**两小时宽限窗口**→下次作业等到下一个真实发生点（避免连续补发）。

**业务规则**：时刻必须 UTC 精度分钟；publishAt≤now 视为立即发布；同组只有一条有效待发布记录集，幂等键=根标识；改期动作省略按 `update`（保守默认，防误触发重发）；重复链锚点不可被改期改写；间隔等待=间隔天数−上次耗时。

### 4.3 delivery（发布执行）——**判定顺序逐步列清**

**职责边界**：作业被唤醒，到内容状态落定 PUBLISHED/ERROR、事件发出为止。作业内部**不向调用方抛错**，一切失败落在 `PublishOutcome` 里。

对外接口：
- `run(rootPostId): Promise<PublishOutcome[]>`；
- `pollPending(integrationId, token): Promise<PendingVerdict{status:'pending'|'ready'|'completed', pendingToken?, platformPostId?, releaseUrl?}>`（平台不透明令牌，通用代码不得解析其结构）；
- `compensate(organizationId, sinceUtc): Promise<{requeued[], fixed[]}>`。

**run 的判定顺序（照抄执行）**：

1. 读根；不存在→`setState(rootPostId,'ERROR','POST_NOT_FOUND')` 并结束（读不到不重试）。
2. `publishAt` 未到→计时器 sleepUntil（持久计时器）。
3. **渠道可用性前置**：`disabled`→原因 `CHANNEL_DISABLED`；`refreshNeeded`→原因 `RECONNECT_REQUIRED`；命中即 `setState(...,'ERROR',reason)` + 发失败通知（带重连入口），**绝不发起投递**，返回 `{class:'stop'}`。
4. 列组内 items（按 delay 排序）。
5. 逐项处理；`index>0` 时先查 `acceptsComments(integration)`，不支持→break 直接收束组（不报错）；再 sleep 相对延迟分钟（后一条评论可引用前一条 `platformPostId`）。
6. **投递尝试循环**（`MAX_TOKEN_RETRIES` 上限内；数值**设计未定义**，按失败分类「可重试仅一次」建议 = 基础尝试+令牌刷新重试 1 次**：需决策**）：
   - `index==0`→`publish(integration,item)`；否则→`comment(integration, lastPlatformPostId, item)`；
   - **成功受理即置 `published=true`——此后任何异常不再投递**（唯一防重复投递依据）；
   - `receipt.status=='pending'` → 进入 resolvePending；拿到最终 receipt → `markPublished(id, final)`；`markPublished` 失败（已发出但回写失败）→ `markUnconfirmed(item,'WRITE_BACK_FAILED')` 并收束；
   - 成功路径记录 `lastPlatformPostId`；根项成功后由 notification 消费成功通知事件。
7. catch 分类（classify）：
   - `class=retry`（令牌已刷新，或**心跳证明活动从未开始**）→ continue（仅令牌刷新与从未开始可再投）；
   - `class=unknown`（超时但已开始 / 无法判定）→ `markUnconfirmed(item, msg)` → return（**绝不重试**）；
   - `class=rejected|stop|其余` → `setState(item.id,'ERROR', msg, platformBody)` + 发通知；`stop` 额外收款并提前退出组（组内其他渠道已在前面处理，不受阻断）；
8. 循环耗尽仍 `!published` → `markUnconfirmed(item,'ATTEMPTS_EXHAUSTED')`（状态不可停留在 QUEUE）。
9. 全组完成→`events.published(outcomes)`（通知与自动化各自消费此通知型事件，**监听方失败不回滚发布**）→ `nextRepeatOccurrence(rootPostId)`（重复链在独立子作业推进，父子解耦）。

**resolvePending（异步回执推进）**：最多 `MAX_PENDING_CHECKS`=90 次（architecture.md 口径），每次间隔 20 秒（总预算 30 分钟）；每轮**只读**查询：
- `status='ready'` → `finalize(integration, pendingToken)` 执行**收尾变更**（如设置封面等，不可逆类活动）→ completed → 回写收据；
- 分类：`retry`→继续（**只读查询失败可重试，不触发重新投递**）；`rejected`→抛 `PLATFORM_REJECTED`（内部）；连续错误≥`MAX_CONSECUTIVE_ERRORS`(数值未定义，建议 3：**需决策**) → break；
- 预算耗尽→返回 undefined → 视为**结果未确认**，不再投递。

**令牌生命周期执行规则（投递路内）**：投递/查询/指标拉取收到**未授权响应**→触发**一次** `refresh(channelId)` →成功则由本层决定重试**一次**；刷新失败→按 `stop`（需重连）处理并通知。

**重试预算表（按活动类型区分，照抄）**：

| 活动类型 | 单次超时 | 心跳超时 | 引擎自动重试 | 说明 |
| --- | --- | --- | --- | --- |
| 读取类（读内容、写状态、通知、Webhook） | 10 分钟 | 无 | 3 次，固定间隔 2 分钟 | 幂等可重试 |
| 状态查询（只读） | 2 分钟 | 无 | 3 次，间隔 10 秒 | 只读无副作用 |
| 投递主帖与转发链 | 30 分钟 | 3 分钟 | **1 次（即不自动重试）** | 不可逆，由作业显式决定 |
| 收尾变更（finalize） | 30 分钟 | 3 分钟 | **1 次（即不自动重试）** | 不可逆，同上 |

心跳的唯一用途：区分「活动从未开始」（无心跳→可安全重投）与「活动已开始但结果未知」（有心跳→必须按未确认处理）。

**compensate / 补偿扫描（每小时）**：
1. `findDueButIdle(nowUtc, GRACE_MS)`：找「publishDate 已到点但仍 QUEUE 且无运行中作业」的内容组，宽限 `GRACE_MS`（重复链场景=2 小时；**其他场景具体值：设计未定义：需决策**）；
2. `state!=QUEUE` 跳过；若有 `intervalInDays` 且 `!isNextOccurrence(group)` → `skipToNextOccurrence`（**重复内容不连续补发**）；否则 `schedule({...group, action:'schedule'})` 补登记（**只重建作业，不重复写内容**）；
3. `reconcilePublishedWithoutUrl()`：PUBLISHED 且缺 releaseURL → 只读平台查询补齐链接（状态仍已发布）。

**后续动作**（发布成功后串行按延迟推进）：重复发布；渠道内插件动作；按互动阈值触发的全局插件动作。**版本化作业定义**：每次语义变更新版本，旧版本保持可执行、不原地修改（对应 Postiz 工作流版本铁律）。

**验收锚点**（D1–D8）：到点发布+链接+一次 Webhook；令牌过期可刷新→刷新后投递成功；刷新被拒→不投递置失败；异步预算耗尽→未确认；超时已受理→不重投；回写链接失败→1 小时内补齐；停用渠道置失败不阻断其他渠道；作业被误删→扫描重建。

### 4.4 channel（渠道接入）——令牌生命周期规则

**职责边界**：用户点添加渠道，到渠道可被投递或明确不可用为止。**所有平台差异的唯一归属地**。

**能力声明字段集（ChannelDescriptor，渠道目录对外形状）**：

```ts
interface ChannelDescriptor {
  identifier: string; name: string;
  dialect: 'plain'|'rich'|'markdown';
  scopes: string[];             // 授权范围
  requiresSecondStep: boolean;  // 授权后需选择页面或主体（两步授权）
  tokenRenewable: boolean;      // 是否存在自动续期作业
  queueWidth: number;           // 该渠道族的并发宽度（独立队列）
  hidden: boolean;              // 由运行配置决定目录是否展示
}
```

与 authoring 的 ChannelCapability 同源（适配器同时声明两者）；`ChannelHealth.reason` 枚举 `TOKEN_EXPIRED/USER_REVOKED/SCOPE_MISSING/PLATFORM_ERROR`。

**授权接入流程**：`beginAuthorization{organizationId, identifier, instanceUrl?}` → 生成授权地址+校验器+**一次性状态**（stateToken 仅服务端暂存；含有效期），返回 `{url, stateToken, expiresInSeconds}`；两步授权的渠道回调后由第一个选择确认（`completeAuthorization{stateToken, code}` 或两步接口），校验**状态归属（跨组织一律拒绝）与有效期**后换令牌；结果 `ChannelCredential{channelId, accessToken, refreshToken?, expiresAtUtc?, profileName?, pictureUrl?}`。**错误约定**：授权失败返回结构化原因（用户拒绝、范围不足、实例不可达）；平台原文不上抛（入 Errors.body/日志）；令牌类失败必须抛**专用类型**以让 delivery 区分「可刷新」与「需重连」。

**令牌生命周期规则**：
1. 授权状态**一次性**（复用/过期/跨组织→`OAUTH_STATE_INVALID`）；
2. **令牌先落库，再启动续期作业**（顺序不可颠倒）；
3. 续期循环 renewLoop：渠道不存在/软删/CONNECTING→退出；`expiresAtUtc` 为空（永久令牌）→不续期；睡到过期时刻（或触达即终止），醒来**重读凭据**（睡间可能被删）→调 `refresh`；刷新被拒（无 accessToken）→ `markState(REFRESH_NEEDED, reason)` + 发 `reconnectRequired` 通知（**前置告知，不等发布时才发现**）并终止循环；成功→单写覆盖令牌与过期时刻；
4. **运行时刷新**：投递/指标拉取收到未授权→刷新一次→调用方决定是否重试（delivery 的规则见 §4.3）；
5. 令牌与刷新令牌**绝不**出现在任何接口响应中；
6. `disabled`/`refreshNeeded`/陈旧态 → 不参与任何投递。

**实例与迁移**：`customInstanceDetails` 加密保存；实例不可达→授权拒绝不写半成品渠道；旧渠道换新平台标识→重新授权路由到新渠道、**原地迁移**（复用记录、保留内容与设置）。

**渠道族并发**：每个渠道族独立执行队列与并发宽度 `queueWidth`，平台限流互不牵连；组内各渠道行共用「每日分钟偏移 postingTimes」配置（改期 API 允许 0..1439、最多 24 项）。

**其他接口**：`listAvailable(organizationId)`（匿名目录，可见性由 hidden/运行配置管理）；`health(channelId)` 返回 `ChannelHealth{channelId, state, lastCheckedAtUtc, reason?}`；`publish/comment/checkStatus/finalize` 由 delivery 独占调用。

---

## 5. 接口清单（api.md 全端点，按模块分组）

通用约定：路径前缀 `/api`（代理剥离）；身份=会话令牌（`auth` 头/Cookie）或接口密钥（`Authorization` 头）或受权连接 `pos_` 前缀令牌；活动组织由 `showorg` 头/Cookie 指定（缺省：有订阅的组织→第一个组织）；创建/改期接口在请求体带既有标识时=更新语义；分页 `page/limit` 响应含 `total`；公开接口按组织**每小时 90 次**限流（429 附 Retry-After）；时刻全部 UTC `YYYY-MM-DDTHH:mm:ss`。
权限列里的「配额」＝permissions.md §5 对应分区判定；判定失败统一 402 `QUOTA_EXCEEDED`（details.section）。

### 5.1 身份与会话

| 方法+路径 | 权限 | 用途 | 关键字段 |
| --- | --- | --- | --- |
| POST /api/auth/register | 匿名 | 注册并创建组织 | — |
| POST /api/auth/login | 匿名 | 登录下发会话 | — |
| POST /api/auth/forgot / forgot-return / activate | 匿名 | 忘记密码/重置/激活 | — |
| GET /api/auth/can-register | 匿名 | 是否开放注册 | — |
| GET /api/user/self | 会话 | 当前用户/活动组织/套餐快照 | user.id/email/timezone(分钟)/tier；organization.id/role/allowTrial |
| GET /api/user/organizations | 会话 | 可切换组织列表 | — |
| POST /api/user/change-org | 会话 | 切换组织（前端清空缓存重取） | organizationId |
| POST /api/user/timezone | 会话 | 设置时区与展示名 | timezone, timezoneName |
| POST /api/user/api-key/rotate | **管理员** | 轮换组织接口密钥（旧密钥立即失效） | — |
| POST /api/user/logout | 会话 | 注销 | — |

### 5.2 内容与排期

| 方法+路径 | 权限 | 用途 | 关键字段 |
| --- | --- | --- | --- |
| POST /api/posts/valid | 会话 | 预复核不落库 | 同 POST /api/posts |
| POST /api/posts | **内容配额**(posts_per_month) | 创建或更新内容组 | 见下方详单 |
| GET /api/posts | 会话 | 日历窗口精简字段 | query: start,end(必填,UTC 日期)、customer,tags,state,query(渠道 ids 逗号分隔)；data: id,group,state,publishDate,integrationId,content(截断),image(首图),intervalInDays,error |
| GET /api/posts/list | 会话 | 分页列表 | page,limit |
| GET /api/posts/old | 会话 | 按日期回溯 | — |
| GET /api/posts/find-slot | 会话 | 组织级下一时隙（集成取并集） | → {date} |
| GET /api/posts/find-slot/:id | 会话 | 指定渠道下一时隙 | → {date}；集成无 postingTimes→回退组织并集（去重） |
| GET /api/posts/:id | 会话 | 详情 | — |
| GET /api/posts/group/:group | 会话 | 按内容组读 | — |
| PUT /api/posts/:id/date | 会话 | 改期/仅改时刻 | body: date(必),action(缺省 update),republish；响应 { publishAt, state, workflowStarted } |
| DELETE /api/posts/:group | 会话 | 删除内容组 | 按 group 整删 |
| POST /api/posts/:id/comments | 会话 | 内容评论 | body, anchor{start,end,quote} |
| PUT /api/posts/comments/:id/resolve | 会话 | 解决/重开评论 | resolved |
| GET POST PUT DELETE /api/posts/tags | 会话 | 标签 CRUD | {value,label} |
| POST /api/posts/generator | **创建配额+ai 配额** | 流式生成候选 | 事件流 chunk/candidate/done/error |
| POST /api/posts/generator/draft | **创建配额** | 整周草稿 | week,year,brief |

POST /api/posts 请求体：`type` enum `draft/schedule/now/update`(必)｜`date`（schedule/update 必填，UTC，须晚于当前时刻）｜`shortLink`｜`tags[{value,label}]`｜`republish`｜`posts[]`(必,≥1)：`{integration.id, group?, settings.__type(必,已注册渠道标识), value[]: {content?, image[]{path,thumbnail?,alt?}, delay?}}`。
响应 200：`{group, rootPostIds[], state}`；错误 422(带 rejections)/403 ALREADY_PUBLISHED/402/404。

### 5.3 渠道（integrations）

| 方法+路径 | 权限 | 用途 |
| --- | --- | --- |
| GET /api/integrations | 匿名 | 可用渠道目录（ChannelDescriptor 视图） |
| GET /api/integrations/list | 会话 | 已连接渠道（元素：id,name,providerIdentifier,picture,disabled,refreshNeeded,inBetweenSteps,time,editor,additionalSettings,customFields,customer） |
| GET /api/integrations/social/:identifier | 渠道配额(channel) | 生成授权地址 |
| POST /api/integrations/social-connect/:identifier | 匿名，凭一次性状态 | 完成授权（校验状态/到期/归属） |
| POST /api/integrations/provider/:id/connect | 渠道配额 | 保存两步授权选择 |
| POST /api/integrations/:id/time | 会话（管理员门槛） | **每日时隙**：body `{time:[{time:120},{time:400}]}`，0..1439，最多 24 项 |
| PUT /api/integrations/:id/custom-name | 会话/管理员门槛 | 自定义名称 0–80 |
| PUT /api/integrations/:id/group | 会话/管理员门槛 | 移入客户分组 |
| POST /api/integrations/:id/settings | 会话/管理员门槛 | 保存渠道附加设置（JSON 模式校验） |
| POST /api/integrations/disable / enable | 会话（管理员门槛） | 停用/启用（启用要求令牌未过期） |
| DELETE /api/integrations | 会话（管理员门槛） | 解除连接（软删除） |
| POST /api/integrations/mentions | 会话 | 提及补全 |
| POST /api/integrations/function | 会话 | 调渠道侧函数 |
| GET POST PUT /api/integrations/:id/plugs | 会话 | 渠道插件配置 |

### 5.4 媒体（media）

| 方法+路径 | 权限 | 用途 |
| --- | --- | --- |
| GET /api/media | 会话 | 分页+搜索(page,search)；元素 id,name,path,thumbnail,type,fileSize,alt,status |
| POST /api/media/upload-server | 会话 | 分片/直传 |
| POST /api/media/upload-simple | 会话 | 简化上传 |
| POST /api/media/:endpoint | 会话 | 对象存储分片动作 |
| POST /api/media/information | 会话 | 保存/更新素材元数据 |
| GET /api/media/:id/status | 会话 | 处理状态 |
| DELETE /api/media/:id | 会话 | 删除素材 |
| POST /api/media/generate-image / generate-video | 会话+**ai 配额** | 生成式素材（产物进库，同同构） |

### 5.5 指标（analytics）

| 方法+路径 | 权限 | 用途 |
| --- | --- | --- |
| GET /api/analytics/:integration | 会话 | 渠道指标，`date`=天数（1..90，非法回落 7） |
| GET /api/analytics/post/:postId | 会话 | 单帖指标，`date`=起始时间戳 |
| GET /api/admin/stats | **平台运营**(isSuperAdmin) | 平台错误与用量统计（脱敏） |
| GET /api/admin/errors | **平台运营** | 错误日志检索 |

响应 `MetricSeries[]`（label/points[date,total]/percentageChange）；指标不可用→空数组，不报错。

### 5.6 协作与设置

| 方法+路径 | 权限 | 用途 |
| --- | --- | --- |
| GET POST DELETE /api/settings/team | **管理员**（team_members 配额条件） | 成员列表/邀请/移除 |
| GET POST /api/settings/shortlink | 会话读/管理员写 | 短链偏好（ask/yes/no） |
| GET POST PUT DELETE /api/signatures | 会话 | 草稿签名 CRUD |
| GET POST PUT DELETE /api/sets | 会话 | 模板集 CRUD |
| GET PUT DELETE /api/webhooks | **管理员**(webhooks 配额) | 端点管理 |
| POST /api/webhooks/send | **管理员** | 测试投递（内网地址拦截 WEBHOOK_TARGET_DENIED） |
| GET POST /api/user/email-notifications | 会话 | 邮件偏好 |
| GET POST /api/oauth/authorize | 会话 | 受权应用确认（用户逐次授权） |
| GET POST PUT DELETE /api/user/oauth-app | **管理员** | 受权应用管理 |

### 5.7 订阅（billing）

| 方法+路径 | 权限 | 用途 |
| --- | --- | --- |
| GET /api/billing | 会话 | 当前订阅与档位 |
| GET /api/billing/renewal | 会话 | 续费日 |
| POST /api/billing/subscribe / embedded | 会话 | 订阅/内嵌结账 |
| POST /api/billing/cancel | 会话 | 取消 |
| POST /api/billing/prorate | 会话 | 变更试算 |
| GET /api/billing/invoices | **管理员** | 发票 |
| POST /api/billing/sync | 会话 | 从支付方同步 |
| GET /api/user/subscription/tiers | **管理员** | 可用档位 |

### 5.8 自动化与公开接口

| 方法+路径 | 权限 | 用途 |
| --- | --- | --- |
| GET POST PUT DELETE /api/autopost | **管理员**(自动化能力，Section `import_from_channels`/套餐 autoPost) | 订阅源规则（url https；选项 onSlot/syncLast/addPicture/generateContent/active） |
| POST /api/autopost/send | 会话 | 预览订阅源条目 |
| POST /api/autopost/:id/active | **管理员** | 启停规则 |
| POST /api/public/v1/posts | **接口密钥**(org-scoped) + posts_per_month | 程序创建内容（_RATE_LIMITED 429/hour 默认 90；201 响应 `{group, rootPostIds[]}`；type 限 draft/schedule/now） |
| GET /api/public/v1/posts | 接口密钥 | 查询内容 |
| PUT /api/public/v1/posts/:id/status | 接口密钥 | 改 draft/schedule |
| PUT /api/public/v1/posts/:id/settings | 接口密钥 | 仅改渠道设置 |
| PUT /api/public/v1/posts/:id/release-id | 接口密钥 | 补录平台帖子标识 |
| DELETE /api/public/v1/posts/:id | 接口密钥 | 删除内容 |
| GET /api/public/v1/integrations | 接口密钥 | 渠道清单 |
| GET /api/public/v1/integration-settings/:id | 接口密钥 | 设置模式+字数/媒体上限（对外复核数据源） |
| GET /api/public/v1/find-slot/:id | 接口密钥 | 下一时隙 |
| POST /api/public/v1/upload / upload-from-url | 接口密钥 | 上传/导入媒体 |
| GET /api/public/v1/analytics/:integration | 接口密钥 | 渠道指标 |
| GET /api/public/v1/me | 接口密钥 | 身份与组织 |
| POST /api/public/v1/integration-trigger/:id | 接口密钥 | 触发渠道侧工具 |

接口密钥**绝不**暴露成员与账单写权限（permissions.md 拒绝行）。

### 5.9 运维与公开预览

| 方法+路径 | 权限 | 用途 |
| --- | --- | --- |
| GET / | 匿名 | 存活探针 |
| GET /api/monitor/queue/:name | 内网 | 队列健康 |
| POST /api/stripe / /api/payment/:provider | 支付方签名 | 计费回调（幂等、绝不抛异常，失败仅记录日志不对外抛——见 errors.md `BILLING_EVENT_FAILED`，恒返 200/answered 语义） |
| POST /api/oauth/register / token | 匿名 | 受权应用动态注册/换令牌 |
| GET /api/public/posts/:id | 匿名 | 公开预览（仅正文+媒体，无凭据） |
| POST /api/public/posts/:id/comments | 匿名，按来源限流 | 公开预览留言 |

---

## 6. 验收回溯（acceptance.md SY1–SY22 → 模块/端点 → 验证类别）

类别定义：**测试**=可在测试环境验证（接口断言/界面走查/合理 mock）；**真实渠道**=需真实平台账号核对；**故障注入**=需人为制造故障（终止作业/断令牌/让端点报错）。（SY15–SY17、SY22 为界面走查项，属 UI 层实现；此处只标注对后端的作用。）

| 编号 | 场景 | 支撑模块/端点 | 验证三分类 |
| --- | --- | --- | --- |
| SY1 | 跨渠道排期发布 | authoring `POST /api/posts`；scheduling 作业；delivery；channel 适配 ×2；`GET /api/posts`、`GET /api/posts/group/:group` | **需真实渠道**（可先以 mock 适配器在测试环境预验） |
| SY2 | 复核拦截 | channel 能力声明；authoring 校验链；`POST /api/posts`、`POST /api/posts/valid` | **测试**（接口断言） |
| SY3 | 就地更新不重发 | authoring 幂等链路；scheduling 作业号不变；`POST /api/posts` | **测试** |
| SY4 | 已发布防重发 | states.md 非法转移；`POST /api/posts`、`PUT /api/posts/:id/date`；`ALREADY_PUBLISHED` 403 | **测试+需真实渠道**（平台侧核对无第二条） |
| SY5 | 异步处理完成 | delivery `resolvePending`；`checkStatus`/`finalize`，20s×90 | **需真实渠道**（真实异步处理，或 mock 适配器+故障注入） |
| SY6 | 结果未确认 | delivery `unknown` 分类；`UNCONFIRMED_OUTCOME`；notification 带「先核对」文案 | **需故障注入** |
| SY7 | 令牌失效前置 | channel `REFRESH_NEEDED` + `reconnectRequired`；delivery 可用性前置；`PUT /api/posts/:id/date` 未动 | **需故障注入**（拒刷新）+测试 |
| SY8 | 渠道重连恢复 | channel 重新授权→ACTIVE（迁移原地完成）；`PUT /api/posts/:id/date`;`GET /api/integrations/social/:identifier` | **需真实渠道** |
| SY9 | 重复链推进 | scheduling `intervalInDays`；`GET /api/posts/find-slot`；事件 | **测试**（需可注入时钟/快进） |
| SY10 | 作业丢失自愈 | delivery/scheduling `compensate`；sweep 重建 | **需故障注入** |
| SY11 | 越权拒绝 | permissions 数据隔离；`404 CROSS_ORG_DENIED` | **测试** |
| SY12 | 切换主体状态失效 | permissions 切换；`POST /api/user/change-org`；`GET /api/analytics/:integration` | **测试**（界面走查；指标属外围） |
| SY13 | 非法状态转移 | states.md Post ERROR 只改 settings→422 | **测试** |
| SY14 | 配额拒绝 | billing decide('channel')；`402 QUOTA_EXCEEDED`；`GET /api/integrations/social/:identifier`、`POST /api/posts` | **测试** |
| SY15 | 页面四态 | UI 层（页面组件四态）；`GET /api/posts`；permissions 只读 | **测试**（界面走查） |
| SY16 | 键盘可达 | UI 层 | **测试**（界面走查） |
| SY17 | 目标语言布局 | UI 层 | **测试**（界面走查） |
| SY18 | 公开接口限流 | automation/API 限流（90/h）；429+Retry-After | **测试**（压测） |
| SY19 | Webhook 与发布解耦 | delivery 成功事件；automation deliver 重试；`/api/webhooks` | **需故障注入**（端点 500） |
| SY20 | 媒体处理失败不阻断 | media `status=error`；authoring `MEDIA_INVALID`；上绕过投递被拒 | **测试** |
| SY21 | 通知可恢复 | notification 邮件失败仅记录可重发；站内仍写 | **需故障注入**（Mailservice 断开） |
| SY22 | 主题与动效降级 | UI 层（reduce-motion） | **测试**（界面走查） |

需求覆盖（RQ→SY）双向表：RQ1→SY1/2/3（authoring）、RQ2→SY2/20、RQ3→SY4、RQ4/5→SY1/3/10（scheduling）、RQ6→SY9（否）、RQ7→SY9（核心重复）、RQ8/9/10/11→SY1/5/6/7/10（delivery）、RQ12/13/14→SY2/7/8/20（channel）、RQ15→SY20（media，否）、RQ16→SY12（analytics，否）、RQ17→SY11/15（workspace，否）、RQ18→SY14（billing，否）、RQ19/20→（无系统级验收，模块级 G/T 验收替代）、RQ21→SY19、RQ22→SY18、RQ23→SY21、RQ24→SY15、RQ25→SY16/17、RQ26→SY22。

**必须在实现中补建的验收基建**：可注入时钟（SY9、SY10、扫描与重复链验证）；可让你制造「已投但未确认」的断点钩子（SY5、SY6）；可强制令牌刷新失败开关（SY7）；可强制 terminate 作业开关（SY10）；订阅源 stub（SY18/SY19/T1–T5）；邮件 stub（SY21/F3）；
另需一个「已投递但回写中断」的断点钩子（SY5、SY6）用于制造已受理而未确认的状态。

---

## 7. 时区 / 时隙 / intervalInDays 的精确语义

### 7.1 时区

- **唯一事实**：所有时刻以 UTC 存储（data.md 一致）；**精度**——data.md「精确到毫秒」，scheduling「时刻精度到分钟」，API 格式 `YYYY-MM-DDTHH:mm:ss`（秒补零）——**实现取一致性：排期时刻统一到分钟、秒补零（`:00`），库内 datetime 尚可保留 ms**（authoring 契约的 publishAt 格式即 `YYYY-MM-DDTHH:mm:00`；**设计未定义： HOUR 偏移不属于 IANA，换算须用 user.timezoneName（IANA），timezone 分钟偏移仅给界面粗算用：需决策**）。
- 用户时区用 `timezone`（分钟偏移 -720..840）+ `timezoneName`（IANA，用于夏令时）双字段；展示层按用户时区换算。
- API 请求与响应**全部** UTC；「时长」单位秒（如 `expiresInSeconds`），「延迟」单位分钟（如 `delay`、`delayMinutes`）。
- 立即发布：`intent=now` 用服务端 `clock.nowUtc()` 落库；`publishAt` 不晚于当前时刻的排期请求同样按立即发布处理（scheduling.md 幂等与恢复条）。

### 7.2 时隙

- 来源：`Integration.postingTimes` —— JSON 数组元素 `{time: N}`，N 为 **0..1439**（自当日零点起的分钟偏移）；默认三个时隙；API `POST /api/integrations/:id/time` 最多 **24** 项。
- 请求模型：`SlotQuery{ organizationId, integrationId?（缺省=全组织时隙并集）, fromUtc }`。
- **find-slot 算法**（scheduling.md）：按天从 `fromUtc` 起逐日扫描；对每天的每个时隙，**取当日该渠道已被排入的内容数量最少的时隙**；找到非满时隙即返回 `{ publishAt: <该日该时隙的 UTC 时刻>, basis:'configured' }`；**一年（365 天）扫描后仍无空档**→回退到**次日首个时隙**并标 `basis:'fallback'`。被占用定义（同渠道同时隙已有 QUEUE 内容）；**“已排时隙冲突的精确判据（同渠道 exclusive 时隙）设计未写死（需决策粒度：按渠道还是按组）；建议按渠道 integrationId 计数，同渠道同时隙最少者胜**。
- 自动化 `useNextSlot:true` 时对 `AUTOPOST` 生成的组用该 API 取推荐时隙，否则以 nowUtc 立即发。

### 7.3 重复 intervalInDays

- 字段：`Post.intervalInDays`（正整数天，**只在根或声明重复义的行上有效**；空=不重复）。
- 动作：每次**成功发布**后由 delivery 调 `nextRepeatOccurrence(rootPostId)` 推进链的**下一次**。计算：`waitMs = max(0, intervalInDays*86_400_000 - (nowMs - publishedAtMs))`，即**等待 = 间隔天数 − 上次发布实际耗时**，避免因发布耗时把后续发生点整体提前堆叠；以**子作业**承载该延迟（`delayMs: waitMs`），父作业结束不回收子作业。

**改期语义**：锚点（首次排期时刻）不可被改期改写；改期只影响**下一次尚未发生的**发生；已发布内容改期必须显式 `republish:=true`，否则 403；重复内容被误改回 QUEUE 且原发布时刻已过、超过**两小时宽限窗口** → 下次作业**等到下一个真实发生点**，避免连续连发。
**补偿扫描规则**：若扫描命中 `intervalInDays` 内容且 `!isNextOccurrence(group)` → `skipToNextOccurrence`（跳到下一真实时刻）而不是立即补发。
**父子解耦**：重复链由**子作业**推进，父作业结束时**不回收**子作业（parentPolicy ABANDON = abandon）。

---

## 8. 设计未定义清单（写码前必须决策的事项）

1. **`GROUP_WRITE_FAILED`**（组写入失败）：出现在 authoring.md 事务代码中，但不在全局错误码表——需决策其码值与 HTTP 映射。
2. **HTTP 状态未定义**的码：ACCOUNT_INACTIVE、ORG_REQUIRED、INVITE_INVALID、OAUTH_SCOPE_MISSING、（PLATFORM_REJECTED/UNCONFIRMED_OUTCOME/PENDING_UNRESOLVED 这些属作业内错误，外露时如何映射）；MEDIA_PROCESS_FAILED 的 500/503 选择。
3. **数值未定**：API 限流上限默认 90/h 但可配置（要从环境变量档名/链路定）；`MAX_TOKEN_RETRIES`、`MAX_CONSECUTIVE_ERRORS`、扫描宽限 `GRACE_MS`（重复链=2h，其他场景未写）；排期触发延迟上限（60s）；每档套餐具体数值（免费/STANDARD/TEAM/PRO/ULTIMATE 的 channels=/postsPerMonth=…）。
4. **实体缺位**：客户分组 CustomerGroup 表、Webhook↔Integration 多对多绑定表、automation 的「已见条目」记录表、Notification 表、签名/模板集/标签表、AuthorizationState 暂存实体、API key 轮换历史、Media 内容指纹列（幂等去重用）。
5. **Integrate.state 显式列**：六态状态机映射三维布尔+生命段，是否加冗余 state 列。
6. **Post.group 唯一索引**：`(group, integrationId) WHERE parentProjectId IS NULL` 未显式落。
7. **slot “已被占用”精确判据**（同渠道 same-slot 计 vs 同组）。
8. **审批流** `approvedSubmitForOrder` 的触发者与状态转移约束。
9. **billing 的具体档位数值**与「FREE 不在 Subscription.subscriptionTier 枚举中」的落库策略（无订阅=免费档 或 落一行 FREE？）。
10. **公开 API 每分钟还是每小时限流**：api.md「每小时 90」，SY18 却说「每分钟超过上限」——两处矛盾，**需决策**（建议以 api.md 小时维度为准，SY18 用故障注入拉开调用次数）。
11. **note**：`GROUP_WRITE_FAILED`（authoring）与 `VALIDATION_FAILED` 的 400/422 双映射（前者构参数错误，后者是内容校验错）须在域名层面统一为两个稳定码或一个码+临时结构。

---

## 9. 实现优先级（必须先建的模块）

按依赖方向与「缺了链路就断裂」原则：

1. **data/models**：上述 12 实体迁移 + 1.13 缺项补建（先落 Post/Integration/Organization/User 4 个根实体）。
2. **channel**：ProviderIDr registry + ChannelDescriptor/ChannelCapability 两个声明面 + 授权一次性状态 + 令牌落库与 renewLoop —— **所有核心域的能力声明源头**，先写。
3. **scheduling**：UTC 时刻规范器 + findSlot + schedule/terminate/start 作业模型（作业号=`post_<rootId>`）—— authoring 的接收端，先于 authoring 提交路径可独立测。
4. **authoring**: 四项复核 + 单事务 upsertGroup + 显式重发护栏 —— 依赖 channel 能力与 scheduling 写权到位。
5. **delivery**：`run()` 判定顺序 + resolvePending + classify + sweep（先做 mock 适配器，才可脱离真实平台做 SY1–SY10 预验）。
6. workspace/billing 判定面（被 authoring/scheduling 调用，需早于首个「配额判定」测试）。
7. 媒体/给定生成/自动化/通知按模块页能力补齐，**后置**（外围，可 mock 关闭）。

---

### 附录 A：引用文件与外部验证

- 设计文档根：`C:\Users\imeep\Documents\cursour\deepseek\gitroomhq\postiz-app\design\`（index.md/architecture.md/modules/{authoring,scheduling,delivery,channel,media,analytics,workspace,billing,notification,automation,assistant}.md/api.md/permissions.md/errors.md/states.md/data.md/acceptance.md）。
- 参考实现仓库：Postiz monorepo（apps/backend NEST / apps/orchestrator Temporal / apps/frontend Vite-React / Prisma 不用 raw SQL）——本摘要照抄为准，若与 Postiz 现有 Prisma 模型冲突以本设计稿优先（验收为准）；**实现时须双向对齐本文档设计决策 vs Postiz 源头（temporal workflow 版本化铁律、绝不无头修改既有 workflow/activity 参数等）。**
