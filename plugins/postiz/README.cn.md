# @veren/postiz（内容排期发布）

面向 DeepSeek Harness 部署的跨渠道内容排期与发布工作台：写一份内容、选几个
渠道、交给时刻去发布，再把平台回执收回来。

## 什么情况下用它

当一个 DSH 部署需要把「一份草稿 + 一个时刻」变成「同一份内容在那一刻投递到
若干渠道，并记下平台的回答」时用它。它拥有持久发布库、按渠道的适配器、撰写
复核、排期语义（时隙 / 改期 / 重复链）以及带失败分类与补偿扫描的发布执行器。

如果部署里没有任何对外投递目标（没有渠道可发），或者已经有托管排期服务回答
这些调用，就不要用它。

## 组成

| 层 | 源码 | 职责 |
| --- | --- | --- |
| domain | `src/domain/` | 闭集词汇：状态、错误码、时刻、契约。纯函数，可单测。 |
| store | `src/store/` | 一个 DSH 存储域（`postiz`），装发布库各表。 |
| channel | `src/channel/` | 适配器注册表、内置 mock 适配器、一次性授权状态机、令牌生命周期（续期扫描 + 刷新重试）、状态转移守卫。 |
| authoring | `src/authoring/` | 四项复核、整组落库、就地更新。 |
| scheduling | `src/scheduling/` | 时刻语义、时隙建议、改期、重复链、作业登记。 |
| delivery | `src/delivery/` | 作业体：投递、异步回执轮询、失败分类、结果落定、补偿。 |
| billing | `src/billing/` | 套餐档位与渠道配额。 |
| notify | `src/notify/` | 发布成功/失败/需重连通知进宿主任务中心。 |
| http | `src/http/` | `/postiz/api` 网关（日历、渠道、提交、改期、渠道动作/接入）与日历投影，供 Web 面板调用。 |
| app | `src/app.ts`、`src/page-*.tsx`、`src/tools*.ts` | Veren 应用：`/apps/postiz/calendar` 与 `/apps/postiz/post/:postId` 两个页面，加 11 个 `postiz__*` 工具。 |

## 一次发布怎么走

1. **提交。** `submit_post`（或 `authoring.submit`）逐渠道复核——设置、字数上限、
   媒体规则、空内容。任何一条拒绝就整组失败并带回逐渠道拒绝清单；一行都不落库。
2. **落库。** 一个内容组展开为每渠道一条根记录；再次提交携带内容项标识时走
   就地更新，不新增行。
3. **登记。** 每条根在 `@veren/effects` 队列里按根 id 占一个作业。登记失败绝不
   回滚内容——补偿扫描会补。
4. **投递。** 队列处理器先等到时刻（`Later`，30 秒粒度），检查渠道可用性，
   调适配器；**投递前**先把尝试账写成 running。拿到 pending 回执就把作业换成
   只读轮询阶段；拿到最终回执才写平台标识与链接。
5. **落定。** 每条退出路径都落 `PUBLISHED` 或 `ERROR` 并带原因。判不出来的结果
   是 `UNCONFIRMED_OUTCOME`，永不自动重投。
6. **补偿。** 每小时扫一次：已到点但没有等待作业的 `QUEUE` 根，补登记作业。
   它只做加法与字段纠正，不新建内容、不删已发布内容。

## 三条铁律

1. **发布库是排期的唯一事实。** 作业只保存进度与计时器；重启后所有等待作业都从
   发布库重建。
2. **平台已受理就结束。** 一旦平台受理，任何后续异常都不许再投一次——尝试账就是
   证据。
3. **判不出的结果不是重试理由。** 超时或查询预算耗尽落「未确认」，并提示作者先到
   平台核对。

## 渠道

内置 `mock` 适配器的存在，是为了在没有真实平台时也能把整条链走通（它还能注入
`reject` / `timeout` / `unauthorized` / `pending` 失败，供验收用）。

**真实**平台适配器也随包交付：`mastodon`（Mastodon 兼容实例）。它走真实 HTTP 与真实
OAuth，渠道行记住自己属于哪个实例，因此同一个适配器能服务任何兼容实例
（`channel.md` C7 与实例迁移规则）：

```yaml
# 部署级的应用凭据（在实例侧注册应用得到）；clientId 留空 = 该渠道不注册，绝不伪造
mastodon:
  clientId: '…'
  clientSecret: '…'
  redirectUri: 'https://your.host/oauth/callback'
  maxLength: 500
```

所有平台差异都住在适配器里：

- `publish` / `comment` / `checkStatus` / `finalize` —— 投递面。
- `beginAuthorization` / `completeAuthorization` / `refresh` —— 可选授权钩子。
- 失败统一抛类型化的 `PlatformFailure`（`unauthorized` / `rate_limited` /
  `rejected` / `unavailable` / `unknown_outcome`）。通用代码只看这个 `kind`——任何通用层
  里都不会出现平台字样。限流只做一次立即重投、不碰令牌；未授权刷新一次重投一次；
  5xx 或超时落"结果未确认"，绝不重投。

渠道治理属于本包，不属于适配器：

- **授权**是绑定组织、带有效期的一次性状态；换取凭据时即消费，因此重放、过期或跨组织
  使用一律 `OAUTH_STATE_INVALID`。同一平台账号重复授权落到同一条记录（id、时隙与历史
  保留，只换令牌）。
- **配额**是档位表；超出上限新增渠道返回 `QUOTA_EXCEEDED`，而重新授权既有渠道不占额度。
- **令牌续期**每五分钟扫一次，临近过期就续；被拒即翻成 `REFRESH_NEEDED` 并发重连通知——
  在发布时刻之前，而不是在那一刻。
- **运行时 401** 刷新一次、重投一次；刷新被拒落 `RECONNECT_REQUIRED`，绝不二次投递。

## Webhook 与邮件（外围触达）

两者在构造上就是**外围的**：工作走同一条持久队列，但失败只改自己的记录——
内容状态一个字节都不会被动。

- **Webhook**（`set_webhook` / `list_webhooks` / `delete_webhook`）：一个地址一个端点，
  订阅闭集事件 `published` / `failed` / `reconnect_required`。每次投递都是一个签名 POST
  ——HMAC-SHA256 覆盖 `${timestamp}.${body}`，头里带 `x-postiz-event`、
  `x-postiz-delivery`、`x-postiz-timestamp`、`x-postiz-signature`——接收方只用密钥即可自证。
  失败会落一条带原因的投递记录并由队列重试；连续失败达到阈值后端点被自动停用（熔断），
  原因留痕（SY19）。
- **邮件**（`set_mail_preference` / `list_mail_outbox` / `resend_mail`）：三类必达邮件
  （成功 / 失败 / 需重连）默认开启、可按用户关闭；发件箱行记 `queued` / `sent` / `failed`
  与尝试次数、最后一次错误。发信失败从不回滚业务，且永远可重发（SY21 / F3 / F4）。
  传输层是接口——缺省写本地日志，真实部署换成邮件服务。

## 模型工具面

三十八个工具，全部前缀 `postiz__`：四个读（`list_posts`、`list_channels`、`post_detail`、
`suggest_slot`）、三个写（`submit_post`、`reschedule_post`、`delete_post`）、四个渠道治理
（`connect_channel`、`finish_channel_connect`、`channel_action`、`renew_channels`）、
六个外围触达（`set_webhook`、`list_webhooks`、`delete_webhook`、`set_mail_preference`、
`list_mail_outbox`、`resend_mail`）、三个接口密钥（`create_api_key`、`list_api_keys`、
`revoke_api_key`）、五个媒体（`ingest_media`、`list_media`、`media_status`、
`delete_media`、`upload_ticket`）、一个指标（`channel_analytics`）与四个订阅源自动化（`set_autopost_rule`、
`list_autopost_rules`、`run_autopost_rule`、`delete_autopost_rule`）与六个组织协作
（`list_members`、`invite_member`、`set_member_state`、`add_comment`、`list_comments`、
`resolve_comment`）与两个智能生成（`generate_content`、`draft_week`）。任何返回值都不含机密字段。

## 智能生成

assistant.md G1–G4：`POST /postiz/api/assistant/generate` 以 Server-Sent Events 逐条返回事件，
`generate_content` 是等价的模型工具面。

- **额度先判**：组织的每月候选额度最先判定；额度用尽只返回一条 `error` 事件
  （`AI_QUOTA_EXCEEDED`）并结束。
- **流一定收尾**：模型失败以 `error` 事件（`GENERATION_FAILED`）收尾——绝不留悬着的连接。
- **候选只是候选**：`draft_week` 只以 `draft` 意图落草稿；生成内容走正常提交路径，与手写内容
  同样过复核（超长候选被拒、不进队列）。
- **两条模型实现**：缺省模板生成器给确定性候选，让额度/收尾/复核规则在任何部署上都能验收；
  真实模型通过 `AssistantModel` 接缝接入（`createLlmModel` 包住 DSH LLM 的流式调用，产物同样
  只是一个候选）。

## 组织协作（成员与评论）

- **成员**（`invite_member` / `list_members` / `set_member_state`）：单人档邀请第二名成员以
  `QUOTA_EXCEEDED` 拒绝（列表不变）；同邮箱返回冲突并带当前状态，不产生第二条成员关系；
  成员是**停用而非删除**，停用后不再占席位。邀请信走既有的邮件发件箱，发信失败只记录、
  不回滚成员关系。
- **评论**（`add_comment` / `list_comments` / `resolve_comment`）：评论可锚定正文片段
  （`start` / `end` / `quote`，写入时与当前正文校验）。正文之后被改写时，锚点报 `invalid`
  **且评论仍在列表里**，同时给出当前片段与引用片段对照——讨论不会因改写而丢失。标记已解决
  不会删除评论。

**如实记录的偏离**：本部署是单组织（`main`），设计里的切换组织（W3）未实现——没有可切换的
成员主体。按偏离记录，不假装支持。

## 订阅源自动化

automation.md T1/T2：一条规则绑定订阅源地址、目标渠道与四个选项；`run_autopost_rule`
（或 `POST /postiz/api/autopost-run`）读取订阅源、按条目标识去重，并经由**与手动提交
完全相同**的复核链提交——自动化不绕过复核。

- 订阅源读取认 RSS、Atom 与 JSON 三种形状，并归一成同一个条目结构。
- 去重键是"规则 + 条目标识"；**提交成功后才写**已发布标记，所以被拒的提交下一轮会重试，
  不会被永久跳过。
- 复核拒绝会把逐渠道拒绝并进 `lastError`；订阅源取不到记原因等下一轮。
- 自动发布内容带 `creationMethod: AUTOPOST`，审计能与人工区分。
- 订阅源地址同样过"内网地址"防护。

## 计费与 Webhook 地址防护

- **内容组月上限**（billing.md P2）：按"当月创建的组"计数（同组多行算一组）；超过档位上限时
  提交以 `QUOTA_EXCEEDED` 拒绝并说明上限，已排队内容不受影响。
- **自建计费**（billing.md P4）：没有支付方凭据时 `billing.mode: auto`（缺省）呈现最高档并跳过
  配额判定；`billing.mode: configured` 配 `billing.plan` 恢复按档位判定。

```yaml
billing:
  mode: auto        # auto | configured | selfhost
  plan: STANDARD    # 只在 mode: configured 时有效
```

- **Webhook 地址防护**（automation.md T5）：回环、内网、链路本地、`*.internal`/`*.local` 或
  非 http(s) 的端点**在保存时**即拒绝，句子点名网段。如实记录的边界：只在 DNS 解析阶段才
  落到内网的地址（DNS rebinding）需要在投递时按解析结果再判一次，本仓当前没有那一步。

## 指标统计

指标按需读取、从不回写：`channel_analytics`（以及 `GET /postiz/api/analytics?channelId=…&days=…`）
给每个指标一条序列，每天一个点，并带环比变化率。analytics.md 的三条规则原样落地：

- 指标只按需读取——不缓存、不归档、不重复读取。
- 令牌在 5 分钟窗口内先续期（`renewed: true`）；续期被拒返回空序列并把渠道留在 `REFRESH_NEEDED`。
- 渠道不声明指标能力、或平台取数失败，返回空序列（并记日志）——**指标缺失绝不报成发布失败**，
  空序列正是界面渲染空态的依据。

天数夹取在 1..90（缺省 7）；趋势由序列自身算出，基数为 0 时给 0 而不是假百分比。平台字段在
适配器内部翻译——通用层只认识 `label / points / percentageChange`。

## 媒体库

媒体面遵循 media.md 的顺序：**先登记 → 再落对象 → 再转码**。

- `ingest_media` 先登记 `processing` 记录，再落对象。落盘失败把记录回滚为 `error` 并带原因
  （绝不出现"有记录无对象"）；落盘成功补路径并入队转码。
- 转码（`runMediaProcessing`）成功把素材变 `ready` 并补缩略图；失败标 `error` 并记原因——
  **记录保留**，失败素材仍可见，草稿仍可保存（M3）。
- 只有 `ready` 素材能投递：提交闸门对处理中/失败/已删/未知引用一律按渠道拒绝并点名
  （`MEDIA_INVALID`）；草稿不过这道闸门。
- 删除是软删：已发布内容与平台副本不受影响（M4）；之后引用它的投递被拒绝并说明原因。
- 嵌入上传用短期一次性票券（`upload_ticket`），只在内存——重启即全部失效，这是刻意的。

## 公开接口（接口密钥 + 限流）

`/postiz/api/public/v1` 是给脚本与其它程序用的对外面。它用接口密钥认证
（`Authorization: Bearer pos_…`），应答形状照设计稿 `{ statusCode, code, message, details? }`：

| 路由 | 用途 |
| --- | --- |
| `GET /postiz/api/public/v1/me` | 钥匙主体、组织套餐与当前窗口用量 |
| `GET /postiz/api/public/v1/posts` | 该组织的日历行 |
| `GET /postiz/api/public/v1/channels` | 渠道（无令牌） |
| `POST /postiz/api/public/v1/posts` | 提交内容（`type`：draft / schedule / now / update） |

密钥通过 `create_api_key`（或 `POST /postiz/api/api-key`）签发：明文 `pos_…` **只返回一次**，
库里只存它的 SHA-256 与 8 位提示。每把钥匙有自己的每分钟桶（缺省 90）；超限返回
`429 RATE_LIMITED` 并带 `retry-after` 头与 `details.retryAfterSeconds`，因此一个调用方
永远饿不死另一把钥匙。注销后的钥匙认证为 `API_KEY_REVOKED`。

## HTTP 网关

Web 面板通过同源的 `/postiz/api` 与宿主通信（JSON 信封 `{ ok, data }` / `{ ok:false, error }`）：

| 路由 | 用途 |
| --- | --- |
| `GET /postiz/api/calendar` | 行（四态 + 投递中提示）、渠道、配额 |
| `POST /postiz/api/submit` | 提交内容组（draft / schedule / now / update） |
| `POST /postiz/api/reschedule` | 改期（已发布内容需 `republish`） |
| `POST /postiz/api/channel-action` | 停用 / 启用 / 断开 / 重连 |
| `POST /postiz/api/channel-connect` | 接入渠道（把两步授权折叠成一次浏览器调用） |

机密字段（令牌、刷新令牌）永不出现在这些响应里。

## 包内结构

- `src/index.ts` —— 插件入口：开域、组面、打开投递队列、注册应用/工具/页面、起泵与扫描、挂网关。
- `src/runtime.ts` —— 组装出的面（存储、注册表、绑定的 submit / schedule / delete / 渠道治理闭包）。
- `src/config.ts` —— `@deepseek-ai/schemastery` 配置：补偿宽限窗、扫描周期、泵 kick 节拍。
- `src/http/` —— 网关（路由、信封、日历投影、挂载）。
- `src/channel/` —— 适配器契约、mock、授权、生命周期、对外投影。

## 常用命令

```bash
pnpm --dir plugins/postiz test        # vitest 单测 + 验收 spec
pnpm --dir plugins/postiz typecheck
pnpm --dir plugins/postiz build
```

## 安装

装组合包，不装本包：

```bash
pnpm --dir deepseek/deepseek-harness dsh plugin --profile web add plugins/postiz-bundle
```

组合包声明了 `@veren/app-host-bundle`：应用框架的行（应用注册表、页面注册表、
任务中心、app-host）由那一个组合包独占插入，永远不会重复插行。

## 已知缺口

- 只有固定组织 id（`main`），多组织成员关系还没接到主体上。
- 目前只有 `mock` 一个适配器；真实平台适配器需要先补齐 OAuth 与令牌治理
  （设计方案的 channel 模块）才可能真发布。
- 通知只有站内（任务中心），邮件通道未接线。
