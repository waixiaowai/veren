# Postiz 系列在 Veren 上的实现计划 / Implementation Plan

> 设计蓝本：`deepseek\gitroomhq\postiz-app\design\`（方案总览见 design/index.md）
> 实现：`plugins/postiz`（`@veren/postiz`）+ `plugins/postiz-bundle`
> 状态：第 2 轮完成——80 条 spec 全绿，typecheck/build/门禁通过，已装进稳定测试节点
> 并在启动记录里观察到 `state: 'active'`
> 最近更新：2026-11-06

## 1. 先立即做了什么 / Immediate Steps（已完成）

按设计的三条硬约束（先落库后启动作业、作业号绑内容根、发布库是唯一事实）落地：

| 步骤 | 内容 | 状态 | 证据 |
| --- | --- | --- | --- |
| P0 | 包骨架：domain（纯词汇）→ store（storage 域）→ 核心域服务 → app（页面+工具）→ bundle | 完成 | `plugins/postiz/src/**`、`plugins/postiz-bundle/**` |
| P1 | 发布库：posts/integrations/post_errors/oauth_states/attempts/jobs 六表 + 幂等键 | 完成 | `src/store/schema.ts`、`src/store/store.ts` |
| P2 | authoring.submit：四项复核 → 整组落库 → 作业登记；就地更新幂等 | 完成 | `src/authoring/*`、`tests/authoring.spec.ts` |
| P3 | delivery：到点投递 → 异步轮询 → 失败分类 → 落定 + 补偿扫描 | 完成 | `src/delivery/*`、`tests/delivery.spec.ts` |
| P4 | channel：适配器契约 + 内置 mock（reject/timeout/unauthorized/pending 注入） | 完成 | `src/channel/*` |
| P5 | 页面：日历页 + 详情页（prompt 组件页）+ 11 个 `postiz__*` 工具 | 完成 | `src/page-*.tsx`、`src/tools*.ts`、`tests/composition.spec.ts` |
| P6 | 渠道治理：一次性授权状态、同账号更新、令牌续期、运行时刷新重试、状态机守卫 | 完成 | `src/channel/authorization.ts`、`src/channel/governance.ts`、`tests/channel.spec.ts` |
| P7 | 配额：套餐档位 + 渠道数上限（`QUOTA_EXCEEDED` 402） | 完成 | `src/billing/quota.ts` |
| P8 | 真实节点安装与激活验证（tarball + repack + profile 安装） | 完成 | `plugins/postiz-bundle/scripts/pack.mjs`、`docs/postiz-acceptance*.md` |
| P9 | 对照验收表逐项记录证据 | 完成（已实现部分） | `docs/postiz-acceptance.cn.md` |

## 2. 复用了什么 / What We Reused

| 基础设施 | 用途 | 出处 |
| --- | --- | --- |
| `ctx.storageDomain`（`defineDomain`/`domainTable`/zod） | 发布库六表持久化 | `plugins/zhihu-ops/src/store/*` 判例 |
| `@veren/effects`（Effects.open/handle/enqueue/cancel/pending/kick + kvEffectStorage） | 持久计时器 + 跨重启续传 + Later 等待 | `plugins/task-center/src/service-pump.ts` 判例 |
| `ctx.apps.register` + `ctx.apps.pages` + page-registry 镜像 | 应用与页面注册 | `plugins/task-workbench/src/index.ts` |
| `ctx.taskCenter.send` | 发布成功/失败/需重连通知进收件箱 | `plugins/zhihu-ops/src/deliver.ts` |
| `@deepseek-ai/schemastery` | 插件 config（宽限窗/扫描周期/泵节拍） | 全仓惯例 |
| `@veren/test-support` 的 `mountAppHost` | 真实 Cordis 宿主装配测试（真 app/page 注册表 + 真 task center + 真 storage） | 5 个应用 spec 共用 |
| `@deepseek-ai/dsh-tools` 的 `defineTool` + 规范值输出 | 模型工具面 | `plugins/crawler/src/tools.ts` 判例 |
| bundle 形态（`dsh.bundle.patch` + `app-host-bundle` 依赖） | 一条 profile 层装好整栈 | `plugins/zhihu-ops-bundle`、`plugins/notebook-bundle` |
| 组合包的 `repack.mjs` 判例 | 本地 tarball 安装时把 `workspace:^` 改写成 `file:` | `plugins/notebook-bundle/scripts/repack.mjs` |

## 3. 包结构 / Package Layout

```
plugins/postiz/                 @veren/postiz      运行时代码
  src/domain/                   闭集词汇：errors/states/contract/inputs/time
  src/store/                    发布库（schema/rows/store）
  src/channel/                  适配器注册表 + mock 适配器 + 授权 authorization + 生命周期 governance
  src/authoring/                复核 validate / 落库 compose+submit
  src/scheduling/               时隙 slots / 排期 scheduler / 重复链 repeat / 作业登记 workflows / 时刻 when
  src/delivery/                 作业体 runner / 回执落定 settle-published / 分类 classify / 补偿 compensate / 工具 helpers
  src/billing/                  配额 quota
  src/notify/                   站内通知（成功/失败/需重连）
  src/app.ts pages.ts page-*.tsx tools*.ts tools-channel.ts   应用面
  tests/                        8 个 spec、80 条用例（含真实宿主装配与端到端验收）
plugins/postiz-bundle/          @veren/postiz-bundle   仅配置的 profile 层 + scripts/pack.mjs
```

拆分依据：单文件 ≤300 行（当前最大 190）、单函数 ≤30 行、按职责聚合；
超过 ~20 源文件再谈拆包（当前 40 个源文件，但仍属同一应用的单一职责域，
按 AGENTS「出现第二职责域才拆」保留单包）。

## 4. 关键设计转译（设计 → Veren 语义）

| 设计中的引擎概念 | Veren 落地 |
| --- | --- |
| 持久计时器（作业等待排期时刻） | `@veren/effects` 的 deliver 行（键=内容根 id，载荷带 stage）；未到点抛 `Later`，30s 粒度重跑 → 触发延迟 ≤60s |
| 作业替代登记（改期重建） | 先 `cancel` 再 `enqueue` 同一键；同一根永远至多一条等待行 |
| 心跳区分"从未开始/已开始未知" | 投递前先写 attempts 行的 `running`（心跳）；崩溃恢复时 running 行存在 = 结果未知，不再重投 |
| 补偿扫描（每小时两类偏差） | `sweep()`：已到点且无等待作业的 QUEUE 根补登记；只做加法 |
| 通知 | `ctx.taskCenter.send` 收件箱 + 任务目标指向详情页/日历页 |
| 重复链 | 成功发布后 `advanceRepeat` 登记下一次发生（等待=间隔−耗时），独立作业键 `rootId#rN` |
| 结果未确认 | `PENDING_UNRESOLVED` / `UNCONFIRMED_OUTCOME` 落 ERROR，文案禁止直接重发 |
| 令牌续期 `renewLoop` | 5 分钟续期扫描（本仓无函数级定时器内核）：到期前续期；被拒 → `REFRESH_NEEDED` + 重连通知 |
| 投递时未授权 → 刷新一次重试一次 | `refreshIntegration` 面 + `classify` 的 `retry` 类：刷新成功重投一次，被拒即 `RECONNECT_REQUIRED` |
| 授权一次性状态 | `oauth_states` 表 + 组织绑定 + 有效期；消费即删（重放/过期/跨组织一律 `OAUTH_STATE_INVALID`） |
| 配额 | `CHANNEL_QUOTA` 档位表 + `assertChannelQuota`（重新授权不占额度） |

## 5. 第 3 轮进展 / Round 3

| 内容 | 状态 | 证据 |
| --- | --- | --- |
| 网关 HTTP 面（`/postiz/api`）：calendar / channels / submit / reschedule / channel-action / channel-connect | 完成 | `src/http/**`、`tests/gateway*.spec.ts` |
| 日历视图投影（四态 + 投递中提示 + 配额） | 完成 | `src/http/calendar-view.ts` |
| 网关挂载（`ctx.inject(['webServer'])`，时序不定不会静默丢失） | 完成 | `src/http/mount.ts`、`tests/gateway-mount.spec.ts` |
| 真机 HTTP E2E：接渠道 → 提交 → 发布 → 跨重启持久化 | 完成 | `docs/postiz-acceptance*.md`「已在真实 profile 上验证」 |
| **真机抓到的缺陷**：effects 队列未 `start()`，所有作业永远等待 | 修复 + 回归锁 | `openDeliverQueue` 调 `queue.start()`、`tests/queue-start.spec.ts` |
| 装配级 E2E（真宿主 + 假 webServer：网关 → 队列 → PUBLISHED） | 完成 | `tests/assembly-gateway.spec.ts` |
| 客户端面板 `postiz-ui`（四态/键盘/双语/主题/降级动效） | 完成（待真机走查） | `plugins/postiz-ui/**`（56 条 spec，含本包自己的界面规则锁） |
| 组合包扩为两行（`postiz` + `postiz-ui`）并装回节点 | 完成 | `plugins/postiz-bundle/{package.json,cordis.patch.yml}`、`dsh --dump-config` |
| **仓库门禁缺口**：六个 UI 门禁硬编码只审 `plugins/forum-ui`，对新包空过 | 记录 + 本包自锁 | `plugins/postiz-ui/tests/rules.spec.ts`、`docs/postiz-acceptance*.md` |

## 7. 第 4 轮进展 / Round 4

| 内容 | 状态 | 证据 |
| --- | --- | --- |
| 真实平台适配器 `mastodon`（Mastodon 兼容实例）：真实 HTTP + 真实 OAuth + 自建实例地址 | 完成（未做活账号验证） | `src/channel/mastodon.ts`、`src/channel/http.ts` |
| 失败分类改为**类型化**：适配器抛 `PlatformFailure(kind)`，通用层不再认识 `MOCK_*` 字样 | 完成 | `src/domain/errors.ts`、`src/delivery/classify.ts` |
| 限流（429）不再误刷新令牌：只做一次立即重投（`refreshFirst` 区分） | 完成 | `src/delivery/runner.ts`、`tests/channel-mastodon.spec.ts` |
| 自建实例地址贯通：一次性状态行 → 渠道行 → 适配器上下文 → 日历视图（令牌永不出现） | 完成 | `src/channel/authorization.ts`、`tests/channel-mastodon-wiring.spec.ts` |
| 真机观察：配额上限在真实节点上生效（第 4 条渠道被 402 拒绝） | 完成 | `verify-gateway.mjs` 复用既有渠道后全绿 |

## 8. 第 5 轮进展 / Round 5

| 内容 | 状态 | 证据 |
| --- | --- | --- |
| Webhook 对外触达（SY19）：端点管理、闭集事件、HMAC 签名、重试上限、连续失败熔断 | 完成 | `src/webhook/{sign,dispatch,handler}.ts`、`tests/webhook.spec.ts`（8 条） |
| 邮件发件箱（SY21/F3/F4）：偏好、入队、失败可重发、无地址不假装成功 | 完成 | `src/notify/{mail,mail-handler}.ts`、`tests/mail.spec.ts`（7 条） |
| 外围面与发布解耦：同一条持久队列三种 kind（deliver/webhook/mail），失败只改自己的记录 | 完成 | `src/scheduling/workflows.ts`、装配测试 `assembly-gateway.spec` |
| 工具面扩到 17 个（4 读 + 3 写 + 4 渠道 + 6 外围） | 完成 | `composition.spec.ts` 断言工具集合 |
| 装配级验证：一次真实发布同时驱动 Webhook 投递与邮件发件（本地接收端收到签名事件） | 完成 | `tests/assembly-gateway.spec.ts` |

## 9. 第 6 轮进展 / Round 6

| 内容 | 状态 | 证据 |
| --- | --- | --- |
| 公开接口（`/postiz/api/public/v1`）：密钥身份、me/posts/channels/submit，应答形状照设计稿 | 完成 | `src/api/public.ts`、`tests/public-api.spec.ts`（11 条） |
| 接口密钥：`pos_` 前缀、只存 SHA-256 + 8 位提示、明文只签发时返回一次、可注销 | 完成 | `src/api/keys.ts`、真机 `/postiz/api/api-key*` |
| 按 key 分桶限流 + `429` + `Retry-After`（SY18） | 完成 | `src/api/ratelimit.ts`、真机 spy：3 次 200 → 第 4 次 429 `retry-after: 60`，另一把钥匙仍 200 |
| 工具面扩到 20 个（新增 3 个密钥工具）/ 网关补 3 条密钥路由 | 完成 | `composition.spec.ts`、`src/tools-api.ts` |

## 10. 第 7 轮进展 / Round 7

| 内容 | 状态 | 证据 |
| --- | --- | --- |
| 媒体库（media.md M1–M4）：记录先落 → 对象再落 → 转码；落盘失败回滚、转码失败保留记录 | 完成 | `src/media/library.ts`、`tests/media.spec.ts`（8 条） |
| 投递闸门：只有 `ready` 素材能投递，处理中/失败/已删/未知一律 `MEDIA_INVALID`；草稿免闸门 | 完成 | `src/media/readiness.ts`、`src/authoring/submit.ts` |
| 软删（M4）：已发布内容与平台副本不受影响；之后引用它的投递被拒并说明 | 完成 | `src/media/library.ts`、真机验证 |
| 嵌入上传票券：一次性、短期、只在内存（重启即失效） | 完成 | `src/media/tickets.ts` |
| 工具面扩到 25 个（新增 5 个媒体工具）/ 网关补媒体三路由；提交入参支持 `media` | 完成 | `composition.spec.ts`、`src/tools-media.ts` |
| 真机验证：入库 → processing → ready（带缩略图）→ 带素材提交成功 → 删除后提交 422、草稿仍成功 | 完成 | 见验收文档「媒体真机（SY20）」 |

## 11. 第 8 轮进展 / Round 8

| 内容 | 状态 | 证据 |
| --- | --- | --- |
| 指标统计（analytics.md N1–N4）：按需序列、环比、范围夹取 | 完成 | `src/analytics/{metrics,service}.ts`、`tests/analytics.spec.ts`（9 条） |
| 令牌临近过期先续期；续期被拒返回空并把渠道留在 `REFRESH_NEEDED`；取数失败降级空态 | 完成 | `src/analytics/service.ts` |
| 适配器指标能力（可选钩子），mock 提供确定性假序列 | 完成 | `src/channel/mock-analytics.ts`、`src/domain/contract.ts` |
| 工具面扩到 26（`channel_analytics`）+ 网关 `GET /analytics`（查询串贯通） | 完成 | `composition.spec.ts`、`src/tools-analytics.ts` |
| 真机验证：两条序列各 7 点带环比、`days=500` 夹到 90、未知渠道 404 | 完成 | 见验收文档「指标真机（N1–N4）」 |

## 12. 第 9 轮进展 / Round 9

| 内容 | 状态 | 证据 |
| --- | --- | --- |
| Webhook 地址防护（automation.md T5）：回环/内网/链路本地/非 http(s) 保存时即拒 | 完成 | `src/webhook/guard.ts`、`tests/billing-guard.spec.ts`、真机 422 |
| 内容组月上限（billing.md P2）：按组计数、超限 `QUOTA_EXCEEDED`、已排队不受影响 | 完成 | `src/billing/quota.ts`、`src/authoring/submit.ts` |
| 自建计费（billing.md P4）：`auto` 呈现最高档并跳过配额；`configured` 恢复按档位 | 完成 | `src/config.ts`、`src/runtime.ts`、真机 `plan: ULTIMATE` |
| 计费配置进 schemastery（`billing.mode` / `billing.plan`），档位贯通网关与公开接口视图 | 完成 | `src/config.ts`、`src/index.ts` |

## 13. 第 10 轮进展 / Round 10

| 内容 | 状态 | 证据 |
| --- | --- | --- |
| 订阅源自动发布（automation.md T1/T2）：规则存储、按条目标识去重、提交成功才写标记 | 完成 | `src/automation/{feed,rule}.ts`、`tests/automation.spec.ts`（11 条） |
| 订阅源读取认 RSS / Atom / JSON，归一成同一条目结构 | 完成 | `src/automation/feed.ts` |
| 自动化不绕过复核：拒绝写进 `lastError`（含逐渠道原因），条目下一轮重试 | 完成 | `src/automation/rule.ts` |
| 工具面扩到 30（4 个规则工具）+ 网关 4 条规则路由 | 完成 | `composition.spec.ts`、`src/tools-autopost.ts` |
| 真机验证：一次触发生成两个内容组，再触发返回跳过列表 | 完成 | 见验收文档「订阅源规则真机（T1/T2）」 |

## 14. 第 11 轮进展 / Round 11

| 内容 | 状态 | 证据 |
| --- | --- | --- |
| 组织成员与邀请（workspace.md W1/W2）：席位上限、停用不占席位、同邮箱冲突带状态、邀请信走发件箱 | 完成 | `src/workspace/members.ts`、`tests/workspace.spec.ts`（8 条） |
| 内容内评论与锚点（W4）：写入校验、改写后保留并标失效、解决不删除 | 完成 | `src/workspace/comments.ts` |
| 工具面扩到 36（6 个协作工具）+ 网关成员/评论路由（路由表化，`dispatch` 回到 30 行内） | 完成 | `composition.spec.ts`、`src/tools-workspace.ts`、`src/http/routes.ts` |
| 真机验证 W1/W2：邀请成功、重复邀请 422 带 `INVITED`、成员列表每邮箱一行 | 完成 | 见验收文档「组织协作真机（W1/W2）」 |
| W3 切换组织 | 记为偏离 | 单组织部署，没有可切换主体 |

## 15. 第 12 轮进展 / Round 12

| 内容 | 状态 | 证据 |
| --- | --- | --- |
| 生成服务（assistant.md G1–G4）：额度先判、SSE 流、失败显式收尾、用量记账 | 完成 | `src/assistant/{model,generate}.ts`、`tests/assistant.spec.ts`（7 条） |
| 两条模型实现：缺省模板生成器（确定性）+ DSH LLM 适配器接缝 | 完成 | `src/assistant/model.ts` |
| 整周草稿（draft_week）：只落 `draft` 意图，绝不排期 | 完成 | `src/assistant/generate.ts` |
| 工具面扩到 38（2 个生成工具）+ SSE 路由 `POST /postiz/api/assistant/generate` 与 `GET /assistant/quota` | 完成 | `composition.spec.ts`、`src/http/stream.ts` |
| 真机验证 G1：7 行 SSE（3 chunk/3 candidate/done）、用量 3/20000、日历不受影响 | 完成 | 见验收文档「生成真机（G1）」 |
| 真机暴露的缺陷：空主体的用量行让存储域下次启动拒绝打开 → 入口加主体断言 + 回归锁，清理坏行后重启正常 | 完成 | `tests/assistant.spec.ts`「生成主体防护」 |

## 16. 第 13 轮进展 / Round 13

| 内容 | 状态 | 证据 |
| --- | --- | --- |
| 真机走查脚本：系统 Edge + Playwright Core 打开稳定节点、点侧栏入口、断言面板 | 完成 | `plugins/postiz-bundle/scripts/verify-panel.mjs`（14/14） |
| 走查覆盖：标题/徽标与行数一致/行内字段/布局容纳/键盘提示/行聚焦/控制台干净/对话框与详情开合 | 完成 | 同脚本、`docs/evidence/postiz-panel.png` |
| **走查抓到真缺陷**：固定高度 flex 页面里列表被压扁、渠道段压行 | 已修 | `styles.ts` 的 `.pz-page > * { flex: 0 0 auto; }`；`tests/rules.spec.ts` 与走查双重上锁 |
| 面板客户端模块在真实宿主里干净加载（本包进入宿主 `plugins/*/client.js` 预加载表） | 完成 | 首页预加载表含 `@veren/postiz-ui/client.js`；走查无 console error |

## 17. 第 14 轮进展 / Round 14（市场交付）

| 内容 | 状态 | 证据 |
| --- | --- | --- |
| 发布 `@veren/postiz` / `@veren/postiz-ui` / `@veren/postiz-bundle` 0.1.0 到 npm.veren.top | 完成 | `npm view … --registry` 均返回 0.1.0 |
| 运行时依赖 `@veren/effects` 转为可发布（移除 `private`）并发布 0.1.0 | 完成 | `packages/effects/package.json`、registry 0.1.0 |
| 市场元数据（中英标题/简介、分类 automation、标签 official、关键词）与 `sources.txt` 登记 | 完成 | `market/market.json`、`market/sources.txt` |
| 生成并部署索引：18 插件 / 0 失败源，公网 HTTP 200 | 完成 | `pnpm market:build`、`pnpm market:deploy` |
| 从 registry 安装验证：`dsh plugin add @veren/postiz-bundle` 整条闭包解析成功 | 完成 | 安装日志 + 重启后网关与面板走查 14/14 |

**为什么动 `@veren/effects`**：组合包要能从市场安装，依赖闭包里就不能有 `private: true` 的
workspace 包；`@veren/effects` 本来就是通用基础设施（`@veren/task-center` 也依赖它），因此按
"可发布"处理而不是把队列代码复制进 postiz。改为可发布后 `check:plugin` 与 `src-artifacts`
门禁仍全绿。

## 18. 第 15 轮进展 / Round 15（可用性修正）

| 内容 | 状态 | 证据 |
| --- | --- | --- |
| 页头写清"做什么 + 三步上手"，区块标题与说明，动作悬停解释，空态三步指引，快捷键加标签 | 完成 | `src/client/{panel-parts,panel-body,state,channels,locales,styles}` |
| 中英词典同步新增键（类型层面强制键一致） | 完成 | `src/client/locales.ts`、`postiz-ui` typecheck |
| 真机走查扩到 16 项（含三步指引与区块标题） | 完成 | `verify-panel.mjs` 16/16 |
| 发布 `postiz-ui@0.1.1` + `postiz-bundle@0.1.1`，索引重建并部署（versions: 0.1.1 / 0.1.0） | 完成 | `npm view`、`market:build`、`market:deploy`、公网索引 |
| 从 registry 装 0.1.1 后真机复验 16/16 | 完成 | 安装日志 + 走查 |

## 19. 第 16 轮进展 / Round 16（补齐页面）

| 内容 | 状态 | 证据 |
| --- | --- | --- |
| 宿主页面补齐（pages.md）：指标、媒体、设置、预览、账单、智能体 6 个新页面 + 原日历/详情 = 8 个 /apps/postiz/* 页面 | 完成 | src/page-*.tsx、	ests/composition.spec.ts |
| 页面读取面：媒体/渠道/成员/配额四组只读投影，页面不 import Service 类 | 完成 | src/pages.ts、src/index.ts |
| 面板四页：日历/指标/媒体/设置，标签栏 + URL 视图状态（tab/channel/range/page/search/state） | 完成 | src/client/{panel-tabs,page-*,view-state,use-view-state,api-extra}.tsx |
| 设计稿 §4 的 PG1/PG2/PG3 真机证据（刷新恢复、后退恢复、断网失败态） | 完成 | erify-pages.mjs 11/11、docs/evidence/postiz-pages.png |
| 发布 0.2.0 三包，索引重建部署（versions: 0.2.0 / 0.1.1 / 0.1.0），从 registry 装回验证 | 完成 | 
pm view、market:*、真机走查 11/11 + 16/16 |
| PG4 角色只读矩阵 / AdminPage | 记为偏离 | 单组织无角色主体、无平台运营面 |

## 20. 第 17 轮进展 / Round 17（UI 美化）

| 内容 | 状态 | 证据 |
| --- | --- | --- |
| 设计资料搜集：本地 `design/ui.md`、`components/basic.md`、`components/business.md`、`components/pages.md` + 外部 2025–2026 仪表盘实践 | 完成 | `research/postiz/ui-research.md` |
| 审计并修复 14 个**本主题不存在**的 CSS 变量（静默失效导致面板发平） | 完成 | 同上「审计结论」 |
| 建立 `--pz-*` 令牌层（绑定真实 `--dsw-alias-*`）+ 排版/间距/圆角/层级/动效规范 | 完成 | `src/client/styles.ts` |
| 视觉重做：分段胶囊标签栏、卡片列表与抬升阴影、分段式状态徽标、表头粘性、对话框层级 | 完成 | `docs/evidence/postiz-calendar.png` |
| 指标页 KPI 卡 + 纯 CSS 迷你柱状图（不引入图表库） | 完成 | `docs/evidence/postiz-analytics.png` / `-dark.png` |
| 发布 `postiz-ui@0.2.2` + `postiz-bundle@0.2.2`，索引重建部署（versions 首位 0.2.2），registry 装回验证 | 完成 | `npm view`、`market:*`、走查 16/16 + 11/11 |

## 21. 第 18 轮进展 / Round 18（周视图与媒体卡片）

| 内容 | 状态 | 证据 |
| --- | --- | --- |
| 日历「列表 / 周视图」切换：7 列按 UTC 日分组、卡片刻度到分钟、左色条表状态、点卡开详情 | 完成 | src/client/{week,week-board}.tsx、docs/evidence/postiz-week.png |
| 周导航（上一周/下一周/本周）+ 今天列高亮 + mode/week 进 URL | 完成 | src/client/view-state.ts、	ests/view-state.spec.ts |
| 媒体页表格 → 卡片网格（类型/大小/日期/状态/删除） | 完成 | docs/evidence/postiz-media.png |
| 周函数单测（周一为始、跨年周、按日分组、丢弃别周） | 完成 | 	ests/week.spec.ts（6 条，UI 测试 70 条） |
| 发布 postiz-ui@0.3.0 + postiz-bundle@0.3.0，索引部署，registry 装回验证 | 完成 | 
pm view、market:*、走查 16/16 + 11/11 |

## 22. 第 19 轮进展 / Round 19（拖拽改期）

| 内容 | 状态 | 证据 |
| --- | --- | --- |
| 周视图卡片拖拽改期：换天保留原时刻、拖拽 id 走 dataTransfer（快速拖放不丢事件） | 完成 | src/client/{week-drag,week-drag-state}.ts、week-board.tsx |
| 失败回弹：拦截改期接口时句子就地显示、卡片留在原列 | 完成 | erify-week-drag.mjs |
| 已发布内容拖拽改为打开改期对话框（重发必须显式勾选），不让拖拽悄悄重投 | 完成 | 同上 |
| 900px 窄屏仍可拖拽改期（PG5） | 完成 | 同上 |
| 纯函数单测：momentInDayOf 保留时分秒、非法输入原样返回 | 完成 | 	ests/week.spec.ts（UI 测试 72 条） |
| 发布 postiz-ui@0.4.0 + postiz-bundle@0.4.0，索引部署，registry 装回后拖拽 e2e 仍 8/8 | 完成 | 
pm view、market:*、真机 |

## 23. 第 20 轮进展 / Round 20（键盘等价 + 拖放稳定性）

| 内容 | 状态 | 证据 |
| --- | --- | --- |
| 周卡「移动到此日」：键盘 Tab/Enter 即可改期，与拖拽同一个处理函数与语义 | 完成 | `week-move.ts`、`week-board.tsx`、`tests/week.spec.ts`（UI 测试 74 条） |
| 网格级拖放改用原生监听器且只绑一次（合成 onDrop 在落点是兄弟卡片内的 badge 时并不可靠） | 完成 | `week-drop.ts`、拖拽 e2e 8/8 |
| 修复 Escape 被键盘作用域吞掉导致对话框关不掉 | 完成 | 面板走查 16/16 |
| 修复已发布内容从菜单改期时对话框不弹（选中行与开对话框分两次 setState） | 完成 | `openRescheduleFor`、键盘 e2e 9/9 |
| 真机 e2e 改用「10 周之后」的隔离周，避免历史测试数据干扰（多次假失败的真因） | 完成 | `verify-week-drag.mjs`、`verify-week-keyboard.mjs` |
| 拖放稳定性三修：拖拽期间卡片 `pointer-events:none`（落点永远命中列）、网格原生监听器只绑一次、e2e 每次跑用独立周与独立分钟 | 完成 | `week-drop.ts`、`week-board.tsx`、`styles.ts` |
| 真机崩溃根因：多实例并发启动导致 `.credentials.yaml` 写锁超时 → 启动失败（清陈旧 `.lock`、只留单实例后稳定） | 确认 | `deepseek\.dsh\logs\startup-*.log` |
| 发布 `postiz-ui@0.5.4` + `postiz-bundle@0.5.4`，索引部署，registry 装回后四套走查 **45/45**（面板 16 + 页面 11 + 拖拽 9 + 键盘 9） | 完成 | `npm view`、`market:*`、真机 |

## 24. 第 21 轮进展 / Round 21（删除内容 + e2e 自清）

| 内容 | 状态 | 证据 |
| --- | --- | --- |
| `POST /postiz/api/post-delete`：软删整组 + 撤销作业，返回删除行数 | 完成 | `http/routes.ts`、`index.ts`（`countGroupOf`）、`gateway.spec.ts` 两条 |
| 详情卡「删除这条内容」：二次确认条、成功后关详情并提示"历史仍保留"、失败句子就地显示 | 完成 | `panel-detail.tsx`、`detail-delete.ts`、`docs/evidence/postiz-detail-delete.png` |
| 结构化拒绝：重复删除 → 404 `POST_NOT_FOUND`；缺 `rootPostId` → 422 `VALIDATION_FAILED`（此前是 500） | 完成 | `runtime.ts`、`routes.ts`（`requiredString` 改抛领域错误） |
| e2e 自清：拖拽/键盘两套走查结束时删除自己造的数据，并断言它离开日历 | 完成 | `verify-week-drag.mjs` 10/10、`verify-week-keyboard.mjs` 10/10 |
| 发布 `postiz@0.6.0` + `postiz-ui@0.6.0` + `postiz-bundle@0.6.0`，索引部署，registry 装回后五套走查 **55/55** | 完成 | `npm view`、`market:*`、真机 |
| 用新接口清理历史测试数据：59 行 → 8 行（保留两条演示内容与真实检查行），截图重拍 | 完成 | `postiz-detail-delete.png`、`postiz-panel.png` |

## 25. 第 22 轮进展 / Round 22（UI 评审 P0 修复）

评审证据集：`docs/evidence/ui-review/`（9 张：列表/详情/周视图/新建/指标/媒体/设置/深色/窄屏）。

| 内容 | 状态 | 证据 |
| --- | --- | --- |
| 周视图详情改浮层：七列保留全宽（列 min 148px），详情覆盖显示并可关闭 | 完成 | `panel.tsx`、`styles.ts`、`verify-week-drag.mjs` 12/12 |
| 详情「发布链接」改成值：渲染「打开原帖 ↗」并带完整 URL tooltip；空值不渲染整行 | 完成 | `panel-detail.tsx`、`02-calendar-detail.png` |
| 媒体列表服务端过滤软删素材（`listMediaOf`），占位 alt「??」不再展示 | 完成 | `media/library.ts`、`media.spec.ts`（+1）、`06-media.png` |
| 发布 `postiz@0.7.0` + `postiz-ui@0.7.0` + `postiz-bundle@0.7.0`，索引部署，registry 装回后五套走查 **57/57** | 完成 | `npm view`、`market:*`、真机 |

## 26. 第 23 轮进展 / Round 23（本地时间 + 新建弹窗）

| 内容 | 状态 | 证据 |
| --- | --- | --- |
| 本地时间词汇 `time-local.ts`：相对说法、UTC 次行、时区名、`datetime-local` 往返、快捷时刻 | 完成 | `tests/time-local.spec.ts`（7 条，UI 测试 78 条） |
| 列表/详情/周卡改本地时间；详情次行标 `UTC hh:mm · Asia/Shanghai` | 完成 | `panel-list.tsx`、`panel-detail.tsx`、`week-board.tsx` |
| 周视图按**本地日**分组，拖拽保留本地时分（`momentInDayOf` 重写）；周标签用本地日期 | 完成 | `week.ts`、`tests/week.spec.ts` |
| 新建/改期弹窗：本地 `datetime-local` + 快捷项（一小时后/明天 9:00/下周一 9:00）+ UTC 备注行；正文 178px | 完成 | `dialog-moment.tsx`、`verify-compose.mjs` 10/10 |
| 发布 `postiz@0.8.1` + `postiz-ui@0.8.1` + `postiz-bundle@0.8.1`，索引部署，registry 装回后六套走查 **67/67** | 完成 | `npm view`、`market:*`、真机 |

## 27. 第 24 轮进展 / Round 24（密集度与动作分层）

| 内容 | 状态 | 证据 |
| --- | --- | --- |
| 三步上手可折叠：默认展开、收起状态进本地存储、刷新后仍记得 | 完成 | `panel-guide.tsx`、`verify-ui-polish.mjs` |
| 列表行正文优先（14px/600），时间/渠道/状态降为次行 | 完成 | `panel-list.tsx`、`ui-review/01-calendar-list.png` |
| 详情动作分区：改期主操作行；删除在分隔线下、危险色、二次确认 | 完成 | `panel-detail.tsx`、`ui-review/02-calendar-detail.png` |
| 指标页真折线 SVG + 环比方向符号 + "对比上 N 天"，删除复读表格 | 完成 | `page-analytics.tsx`、`ui-review/05-analytics.png` |
| 发布 `postiz@0.9.0` + `postiz-ui@0.9.0` + `postiz-bundle@0.9.0`，索引部署，registry 装回后七套走查 **81/81** | 完成 | `npm view`、`market:*`、真机 |

## 28. 第 25 轮进展 / Round 25（设置卡片化 + 深色分层）

| 内容 | 状态 | 证据 |
| --- | --- | --- |
| 设置页四分区卡片化：标题 + 一句用途 + 内容，滚动时不再糊成一片 | 完成 | `settings-card.tsx`、`page-settings.tsx`、`ui-review/07-settings.png` |
| 密钥行完整 hint + 一键复制（含"已复制"反馈，剪贴板内容与 hint 一致） | 完成 | `verify-settings.mjs`、`postiz-settings.png` |
| Webhook 占位符改成短 URL 示例，不再被输入框截断 | 完成 | `locales.ts` |
| 深色主题分层：卡片升一层 + 细线加强 + 三级文本提亮，亮度差可测（Δ23） | 完成 | `styles.ts`、`postiz-settings-dark.png`、`ui-review/08-calendar-dark.png` |
| 发布 `postiz@0.10.0` + `postiz-ui@0.10.0` + `postiz-bundle@0.10.0`，索引部署，registry 装回后八套走查 **89/89** | 完成 | `npm view`、`market:*`、真机 |

## 29. 第 26 轮进展 / Round 26（媒体页 + 加载骨架 + 空态）

| 内容 | 状态 | 证据 |
| --- | --- | --- |
| 媒体卡：删除改右上角图标（带 aria-label），大小用人类可读单位，入库表单写明"只登记素材信息" | 完成 | `page-media.tsx`、`format-bytes.ts`、`tests/format-bytes.spec.ts`、`verify-media.mjs` |
| 媒体空态升级为标题 + 一句话 + 步骤 | 完成 | `page-media.tsx`、`docs/evidence/postiz-media.png` |
| 加载态改骨架块（列表/指标/媒体），慢网下不再是一行"读取中" | 完成 | `skeleton.tsx`、`state.tsx`、`verify-media.mjs`（延迟 `/media` 实测 3 张骨架卡） |
| 发布 `postiz@0.11.0` + `postiz-ui@0.11.0` + `postiz-bundle@0.11.0`，索引部署，registry 装回后九套走查 **99/99** | 完成 | `npm view`、`market:*`、真机 |

## 30. 第 27 轮进展 / Round 27（列表分组 + 周视图空列）

| 内容 | 状态 | 证据 |
| --- | --- | --- |
| 列表按今天 / 本周 / 更早分段（`listGroupsOf` 纯函数 + 单测，行下标不变） | 完成 | `list-groups.ts`、`panel-list.tsx`、`tests/list-groups.spec.ts` |
| 周视图空列「空闲 + ＋在这天新建」，打开新建弹窗并预填该天本地 09:00 | 完成 | `week-board.tsx`、`morningOfLocalDay`、`openComposeAt`、`verify-ui-polish.mjs` |
| 棋盘常驻拖拽提示（鼠标与键盘两条路） | 完成 | `weekDragHintShort`、`ui-review/03-week-view.png` |
| 发布 `postiz@0.12.0` + `postiz-ui@0.12.0` + `postiz-bundle@0.12.0`，索引部署，registry 装回后九套走查 **103/103** | 完成 | `npm view`、`market:*`、真机 |

## 31. 第 28 轮进展 / Round 28（指标空态 + 评审闭环）

| 内容 | 状态 | 证据 |
| --- | --- | --- |
| 指标空序列：空态改为「标题 + 原因 + 排查步骤」，不再是单行提示 | 完成 | `page-analytics.tsx`、`analyticsEmptyTitle/Steps` |
| 指标数据加载后显示「数据读于 hh:mm（本机时间）」 | 完成 | `analyticsUpdatedAt`、`verify-ui-polish.mjs` 19/19 |
| 双语文档 `docs/postiz-ui-review.md` / `.cn.md`：九张截图 + 每屏评审结论 + 断言索引，验收表反向链接 | 完成 | `docs/postiz-ui-review.cn.md`、`docs/postiz-acceptance*.md` |
| 发布 `postiz@0.13.1` + `postiz-ui@0.13.1` + `postiz-bundle@0.13.1`，索引部署，registry 装回后九套走查 **104/104** | 完成 | `npm view`、`market:*`、真机 |

## 32. 评审剩余项 / Remaining Review Items

按评审结论，剩余待做（下一轮起）：

1. **P0-时区**：列表/详情/弹窗改用本地时间 + 相对时间（今天/明天/周五），UTC 降为次行；
2. **P0-新建弹窗**：正文 textarea 至少 8 行；发布时间换 `datetime-local` + 快捷选项（现在/1 小时后/明天 9 点），不再要求手打 ISO；
3. **P1**：首屏三步卡默认折叠、列表行重排（正文优先）、详情危险动作分区、指标真折线、设置卡片化、深色分层、媒体卡按钮与单位、空态插画/skeleton。

## 27. 下一轮工作 / Next Round

- 测试数据累积：稳定节点上现有 58 条日历行，多为历次 e2e 留下的 `draft`/`QUEUE`（都在 10 周以外、mock 渠道）；有发布接口后应补 `DELETE /posts` 并在 e2e 末尾自清。
- 下一轮候选：详情面板平台预览（按渠道模拟字体/行宽 + 发布链接）、空态插画、月视图、媒体缩略图占位块。

1. **真实 Mastodon 活账号验证**：需要实例凭据（本次环境没有）；目前只用本地假实例覆盖了 OAuth 与发布/续期错误分类。
2. **发布提交与 tag**：`chore(release): 0.1.0` 提交与 `v0.1.0` tag 未打（工作区还有其他在飞的改动，留待统一提交）。
2. **限流的跨进程一致**：多实例部署需要共享计数存储（当前为进程内滑动窗口，已记为偏离）。
2. **媒体二进制落盘**：当前缺省实现只按指纹派生路径（不落字节），真实部署需接对象存储。
3. **真机浏览器走查面板**（SY15–SY17/SY22 最终证据）。
4. **真实 Mastodon 活账号验证**（需凭据）。
5. **市场发布**：版本 bump + `pnpm publish` → `market/sources.txt` 加组合包。
6. **仓库工具化**：六个 UI 门禁从 `plugins/forum-ui` 一般化到所有 `dsh.client` 包。
