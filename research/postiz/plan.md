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

## 10. 下一轮工作 / Next Round

1. **媒体处理面（SY20 剩余）**：上传/处理流水线、失败回滚记录、草稿可保存。
2. **限流的跨进程一致**：多实例部署需要共享计数存储（当前为进程内滑动窗口，已记为偏离）。
3. **真机浏览器走查面板**（SY15–SY17/SY22 最终证据）。
4. **真实 Mastodon 活账号验证**（需凭据）。
5. **市场发布**：版本 bump + `pnpm publish` → `market/sources.txt` 加组合包。
6. **仓库工具化**：六个 UI 门禁从 `plugins/forum-ui` 一般化到所有 `dsh.client` 包。
