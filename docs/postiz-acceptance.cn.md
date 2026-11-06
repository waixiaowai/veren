# Postiz 应用：验收证据

> 对照目标：`deepseek/gitroomhq/postiz-app/design/acceptance.md`（SY1–SY22）与四个
> 核心域自己的验收表（A1–A6、S1–S6、D1–D8、C1–C7）。
> 实现：`plugins/postiz`（`@veren/postiz`）+ `plugins/postiz-bundle`。
> 最近一次运行：2026-11-06（第 2 轮），80 条单测/验收 spec 全绿；已装进稳定测试节点
> `deepseek/.dsh` 并在启动记录里观察到 `state: 'active'`。

## 已自动验证（spec 证据）

| 项 | 断言内容 | spec |
| --- | --- | --- |
| SY1 | 两渠道排期发布：一个内容组两条根，时刻前均为 QUEUE，到点后都落 PUBLISHED 并带平台链接 | `tests/acceptance.spec.ts` › SY1 |
| SY3 | 用同组同内容项标识再提交：行数仍 2，内容就地更新 | `tests/acceptance.spec.ts` › SY3、`tests/authoring.spec.ts` |
| SY4 | 已发布根不带重发意图再提交抛 `ALREADY_PUBLISHED`，平台侧仍是 2 条 | `tests/acceptance.spec.ts` › SY4 |
| SY2 | 280 上限渠道提交 300 字只对该渠道返回 `TOO_LONG`，且一行不落库 | `tests/authoring.spec.ts` › validateInput |
| SY5 | 异步（`pendingSeconds`）投递轮询到完成，落 PUBLISHED 且只一次 | `tests/delivery.spec.ts` › async pending |
| SY6 | 注入超时落 `UNCONFIRMED_OUTCOME`，尝试账记 `unconfirmed`，再跑不重投 | `tests/delivery.spec.ts` › D4/D5 |
| SY7 | `REFRESH_NEEDED` 渠道落 ERROR `RECONNECT_REQUIRED` 且不调适配器；`DISABLED` 落 `CHANNEL_DISABLED`；发布时刻前的续期被拒会把渠道翻成 `REFRESH_NEEDED` 并发重连通知 | `tests/delivery.spec.ts` › D2/D3、`tests/channel.spec.ts` › C4/SY7 |
| SY8 | `REFRESH_NEEDED` 渠道重新授权后换令牌回 `ACTIVE`（历史内容仍归该渠道）；可用渠道上的"重新授权"被拒 | `tests/channel.spec.ts` › 状态机守卫 |
| SY10 | 丢掉等待作业后跑补偿扫描，只重登记已到点的根；随后发布且不新增内容行 | `tests/acceptance.spec.ts` › SY10 |
| SY11 | 别的组织的根一律 `POST_NOT_FOUND`（不泄露内容）；别的组织的渠道 `CHANNEL_NOT_FOUND` | `tests/acceptance.spec.ts` › SY11/SY12、`tests/channel.spec.ts` |
| SY13 | ERROR 根只改设置被拒，返回 `VALIDATION_FAILED` | `tests/authoring.spec.ts` |
| SY14 | 免费档渠道上限拒绝第二条渠道并返回 `QUOTA_EXCEEDED`；同账号重新授权不占额度 | `tests/channel.spec.ts` › C1 |
| SY20 | 媒体规则不合规按渠道拒绝 `MEDIA_INVALID`（mock：超过 4 个媒体） | `tests/authoring.spec.ts`（复核链） |
| A1 | 逐渠道拒绝 `TOO_LONG`，句子带上限与当前字数 | `tests/authoring.spec.ts` |
| A3 | 就地更新路径保持行数、组标识与作业号 | `tests/authoring.spec.ts` |
| A4 | 已发布护栏；带 `republish: true` 的路径接受重新入队 | `tests/authoring.spec.ts` |
| S1 | 改期先终止旧作业，再以同一 `post_<rootId>` 作业号重建 | `tests/scheduling.spec.ts` |
| S2 | 已发布改期不带重发=`ALREADY_PUBLISHED`；ERROR 根可免费重排 | `tests/scheduling.spec.ts` |
| S3 | 当日时隙占满时，时隙建议推到次日首个时隙 | `tests/scheduling.spec.ts`、`tests/domain.spec.ts` |
| S4 | 重复等待 = `间隔 − 已耗时`，永不为负 | `tests/scheduling.spec.ts` |
| S5 | 整组移动保持一个组，每根各自重建一条作业 | `tests/scheduling.spec.ts` |
| S6 | 登记失败返回 `workflowStarted: false`，行保持 QUEUE | `tests/scheduling.spec.ts` |
| D1 | 到点发布、回执落库、一条成功通知 | `tests/delivery.spec.ts` |
| D2 | 渠道非 ACTIVE 时永不进适配器 | `tests/delivery.spec.ts` |
| D4 | 查询预算耗尽落 `PENDING_UNRESOLVED`，不重投 | `tests/delivery.spec.ts` |
| D7 | 转发链子项在主帖后作为回复发出，并等待自己的延迟 | `tests/delivery.spec.ts` |
| D8 | 补偿扫描只重登记「已到点且无等待作业」的根 | `tests/scheduling.spec.ts` › sweep |
| C1 | 免费档渠道上限拒绝并指明分区（402） | `tests/channel.spec.ts` |
| C2 | 同平台账号重复授权落到同一条记录（id 不变、令牌替换、行数不变） | `tests/channel.spec.ts` |
| C3 | 重放、过期、跨组织的一次性状态一律 `OAUTH_STATE_INVALID` | `tests/channel.spec.ts` |
| C4 | 续期被拒 → `REFRESH_NEEDED` + 重连通知 | `tests/channel.spec.ts` › C4/SY7 |
| C6 | 投递时未授权 → 刷新一次重投一次，平台侧只一条；刷新被拒 → `RECONNECT_REQUIRED`，绝不二次投递 | `tests/delivery.spec.ts` › C6 |
| C7 | 未知渠道在任何写入之前就被拒 | `tests/channel.spec.ts` |
| 组合包 | patch 只插应用一行、行能从自身依赖解析、框架只经 `app-host-bundle` 带入、成员无 bundle 声明 | `plugins/postiz-bundle/tests/bundle.spec.ts` |
| 真实宿主装配 | 真 Cordis 宿主（真应用/页面注册表、真任务中心、真存储域）上：应用激活、两页注册、11 个 `postiz__*` 工具绑定、卸载无残留 | `tests/composition.spec.ts` |
| C7 / 实例地址 | 带 `instanceUrl` 接入的渠道把它记在一次性状态行与渠道行上；日历视图返回它（令牌永不出现）；未注册应用凭据的渠道以 `CHANNEL_NOT_FOUND` 拒绝 | `tests/channel-mastodon-wiring.spec.ts` |
| 真实平台投递 | 对真实本地 HTTP Mastodon 兼容实例：`publish` 带 `Bearer` 并落 `PUBLISHED` 与平台链接；422 落 `ERROR PLATFORM_REJECTED` 且平台原文进错误账；503 落"结果未确认"且只投一次 | `tests/delivery-mastodon.spec.ts` |
| SY19 Webhook 与发布解耦 | 端点回 500 不影响发布结果（装配级测试在端点持续失败时照常发布成功）；投递记录保留原因与尝试次数，重试有上限，连续失败达阈值即停用端点在案 | `tests/webhook.spec.ts`、`tests/assembly-gateway.spec.ts` |
| Webhook 签名 | 每次投递都签名（HMAC-SHA256 覆盖 `${timestamp}.${body}`）；接收方只用密钥即可自证，密钥不对则校验失败 | `tests/webhook.spec.ts` |
| SY21 通知可恢复 | 传输失败把发件箱行记成 `queued` 带尝试次数与最后错误，到上限转 `failed`；重发重新入队，成功即 `sent`；站内通知始终写入 | `tests/mail.spec.ts` |
| F4 邮件偏好 | 关闭成功邮件后不再发信，站内通知照常 | `tests/mail.spec.ts` |
| F1/F2 需处置事项 | 发布成功/失败/需重连各产生一条任务中心通知并带直达链接（成功到详情页，重连到日历页渠道区） | `tests/delivery.spec.ts`、`tests/channel.spec.ts` |
| 失败按类型分类 | 适配器抛 `PlatformFailure(kind)`；401→`retry` 带刷新、429→`retry` 不刷新、4xx→`rejected` 带原文、5xx/超时→`unknown`；mock 的文本前缀仅作兜底 | `tests/channel-mastodon.spec.ts`、`tests/delivery.spec.ts` |

## 已在真实 profile 上验证（稳定测试节点）

| 步骤 | 证据 |
| --- | --- |
| 打包与安装 | `node plugins/postiz-bundle/scripts/pack.mjs` 打出 `@veren/effects` + `@veren/postiz` + `@veren/postiz-bundle` 三个本地 tarball，并把未发布的第一方依赖改写成 `file:` 条目；`dsh plugin --profile web add …/veren-postiz-bundle-0.1.0.tgz` 报 `+ @veren/postiz-bundle 0.1.0`。 |
| profile 清单 | `deepseek/.dsh/profiles/web/package.json` 的 `dependencies` 与 `dsh.profile.bundles` 都含该组合包。 |
| loader 组合 | `dsh --profile web --dump-config` 打出 `# == @veren/postiz-bundle` 后紧跟 `- id: postiz / name: '@veren/postiz'`，且在 profile 自身用户层之前只插一次。 |
| 运行时激活 | 启动记录含 `id: 'include:postiz', module: '@veren/postiz', version: '0.1.0', state: 'active', missing: []`。 |
| 隔离 | profile 的 `.modules.yaml` 里 `storeDir` 落在 `deepseek/.dsh/` 内（未与桌面 home 共享 store）。 |
| 依赖图 | 在 profile 目录里 `node -e "import('@veren/postiz')"` 能把全部 `@deepseek-ai/*` peer 从 profile 自己的 `node_modules` 解析出来。 |
| **HTTP 网关（真机）** | 运行中的节点上 `GET /postiz/api/calendar` 返回 `{"ok":true,"data":{"rows":[],"channels":[],"quota":{"plan":"STANDARD","limit":3,"used":0}}}`——插件自己的 webServer 路由在真实宿主里挂上了。 |
| **渠道接入（真机）** | `POST /postiz/api/channel-connect {providerIdentifier:'mock', code:'acct-demo'}` 返回 `state: ACTIVE` 的渠道，响应里没有令牌。 |
| **提交与发布（真机）** | `POST /postiz/api/submit {intent:'now'}` 返回 `{group, rootPostIds:[…], workflowStarted:true}`；6 秒内 `GET /postiz/api/calendar` 显示该行 `PUBLISHED` 且带 `releaseUrl: https://mock.platform/post/…`。 |
| **公开接口真机（SY18）** | `POST /postiz/api/api-key {label, limitPerMinute:3}` 签发钥匙（`pos_…`，明文只返回这一次），随后带 `Authorization: Bearer …` 调 `GET /postiz/api/public/v1/me`：三次 200，第四次 `429` 且 `retry-after: 60`；同一窗口内第二把钥匙仍 200；注销后变 401；`GET /postiz/api/api-keys` 只回显提示，库文件里只有 `keyHash`。 |
| **Webhook 真机（SY19）** | 在运行中的节点上 `POST /postiz/api/webhook {url, events:['published']}` 后，一次真实发布把签名事件投到了本地接收端：`x-postiz-event: published`、投递 id、时间戳与 HMAC `x-postiz-signature` 齐全，载荷含 `postId` / `channelId` / `provider` / `content` / `releaseUrl` / `platformPostId`。 |
| **邮件发件箱真机（SY21）** | `GET /postiz/api/mail` 列出同几次发布产生的 `published` 邮件，状态 `sent`——邮件面在真实宿主上确实随发布事件走。 |
| **跨重启持久化** | 重启前停在 `QUEUE` 的行，重启后回来是 `PUBLISHED`（发布库是事实，作业从它续传）。 |

### 真机 E2E 抓到的缺陷（已修 + 回归锁）

effects 队列在 `start()` 之前不派发任何行。`openDeliverQueue` 只装 handler、装配层只
kick，导致**真实节点上每一条投递作业都永远停在等待态**。单测没抓到，因为测试装备自己
调了 `queue.start()`。现在 `openDeliverQueue` 负责 start，`tests/queue-start.spec.ts`
把"入队即派发、无需外部 start"钉成回归锁。

说明：profile 会对**每一个**在 `app-host` 接上页面镜像之前注册的应用打同一条
page-mirror 警告（forum、task-workbench、notebook、zhihu-ops 与 postiz 都一样），
这是既有的 profile 装配次序现象，不是 postiz 的缺陷。profile 还带 4 条既有的
`unrecognized Loader tree carrier` 诊断——把 postiz 组合包从清单里去掉后它们依旧存在，
因此与本组合包无关。

## 浏览器面板（`@veren/postiz-ui`）

| 项 | 交付内容 | 证据 |
| --- | --- | --- |
| SY15 页面四态 | `src/client/state.tsx` 把加载（role=progressbar）/ 失败（role=alert + 重试，原样展示网关句子）/ 空（带"新建内容"出口）/ 正常集中在一个组件里，调用方无法漏分支 | `plugins/postiz-ui/tests/rules.spec.ts` |
| SY16 键盘可达 | 方向键在列表间移动、Enter 打开详情、Esc 关闭、`r` 改期、`n` 新建；每个可聚焦控件都有 `:focus-visible` 规则 | `plugins/postiz-ui/tests/keyboard.spec.ts`、`rules.spec.ts` |
| SY17 目标语言布局 | 所有可见文案走绑定 locale（zh/en 键集一致），JSX 标签间没有硬编码中文，动作换行而不是截断 | `plugins/postiz-ui/tests/rules.spec.ts`、`locales.spec.ts` |
| SY22 减少动效 | 样式表在 `prefers-reduced-motion` 下取消位移/过渡，只留透明度或跳变 | `plugins/postiz-ui/tests/rules.spec.ts` |
| 网关一致性 | 面板读写的是 `postiz__*` 工具所用的同一个 `/postiz/api` 网关（同一份存储记录，绝不出现第二个事实源） | `plugins/postiz-ui/tests/api.spec.ts` |
| 宿主装配 | 组合包先插 `postiz` 再插 `postiz-ui`；profile 的 loader 树可见两行；profile 里存在 `lib/client.js` | `plugins/postiz-bundle/tests/bundle.spec.ts`、`dsh --dump-config`、profile `node_modules` |

**本轮发现的仓库级门禁缺口（非 postiz 专属）**：六个 UI 门禁（`check-locales`、
`check-hardcoded-labels`、`check-theme-tokens`、`check-focus-rings`、`check-four-states`、
`check-fetch-status`）目前硬编码只审 `plugins/forum-ui/**`，因此对新包是**空过**——它们
根本不读新包。`plugins/postiz-ui/tests/rules.spec.ts` 用同样四条规则审本包自己的源码，
让通过不是靠空过；把这些脚本一般化是另一项仓库工具任务。

仍未验证：面板的真实浏览器走查（打开固定入口、点侧栏入口、用 Tab 走一遍）。到 loader 行、
构建出的客户端模块与网关为止都已验证；视觉与交互那一步需要人或者浏览器驱动。

## 尚未验证（及原因）

| 项 | 状态 | 原因 |
| --- | --- | --- |
| SY9 三天重复链（活链） | 部分验证 | 等待算法、每次发生的键与独立登记都已单测；跨天的活链需要真实时钟跑数天。 |
| SY12 切换主体 | 尚不适用 | 固定单组织（`main`），成员关系未接到主体。 |
| SY15 页面四态 | 部分 | 页面如实渲染（空正文 + 首屏消息）；浏览器侧四态 UI 现由 `postiz-ui` 交付并单测，见上表。 |
| SY16/SY17/SY22 键盘、布局、降级动效 | 已实现、待真机走查 | 代码与规则锁在 `plugins/postiz-ui`，浏览器视觉/交互走查仍待做。 |
| SY18 公开接口限流 | 已在真机验证 | `/postiz/api/public/v1` 下：`limitPerMinute: 3` 的钥匙前三次 200，第四次 `429 RATE_LIMITED` 且带 `retry-after: 60` 与 `details.retryAfterSeconds`；同一窗口内第二把钥匙仍 200（按 key 分桶）；注销后 401；密钥列表只回显 8 位提示，库里只有 SHA-256。单测锁在 `tests/public-api.spec.ts`。 |
| ~~SY18 公开接口限流~~（旧记录） | | 对外/公开接口层（API Key、按 key 的分桶、`429` + `Retry-After`）未建；`/postiz/api` 网关是面板自己的同源面，尚无 key 身份。 |
| SY20 媒体处理失败 | 部分 | 媒体规则已按渠道校验（越界即按渠道 `MEDIA_INVALID` 拒绝）且草稿仍可保存；上传/处理流水线本身（缩略图、重试、回滚记录）未建。 |
| 真实平台适配器（任何需要平台的 C 项） | 已实现、未做真账号验证 | `mastodon` 适配器（Mastodon 兼容实例）实现了完整契约——publish / comment / checkStatus / finalize 加三个授权钩子——并对**真实的本地 HTTP 假实例**跑通了投递（`tests/delivery-mastodon.spec.ts`、`tests/channel-mastodon.spec.ts`）。唯一缺的一步是真实例上的活账号（需要本环境没有的凭据）。 |

## 如何复跑

```bash
pnpm --dir plugins/postiz test
pnpm --dir plugins/postiz typecheck
pnpm --dir plugins/postiz-ui test
pnpm --dir plugins/postiz-ui build
pnpm --dir plugins/postiz-bundle test
node plugins/postiz-bundle/scripts/pack.mjs
node plugins/postiz-bundle/scripts/verify-gateway.mjs http://127.0.0.1:3080
node scripts/check-plugin-manifests.mjs   # 插件清单门禁
node scripts/check-function-length.mjs    # 单函数 ≤30 行
```

## 对设计的有意偏离

- **工作流引擎用 `@veren/effects` + 2 秒 kick 节拍**，不是 Temporal。设计的硬约束
  全部保留：发布库是排期唯一事实、作业只带进度与计时器、改期先终止再重建、
  补偿扫描重建丢失的作业。
- **尝试账替代心跳。** 设计用「有心跳/无心跳」区分「从未开始」与「已开始但未知」；
  这里在平台调用前先写 `running` 尝试行，它也是唯一的防重投依据。
- **令牌续期用 5 分钟扫描，不是进程内 sleep 循环。** 本仓没有函数级定时器内核；
  语义（到期前续期、被拒即变成可见的"需重连"）与设计的 `renewLoop` 一致。
- **`GRACE_MS` 取配置默认值（5 分钟）**，因为设计未给该数值。
- **固定单组织 id**，直到成员关系接到主体。
