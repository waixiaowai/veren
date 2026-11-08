# Postiz 应用：验收证据

> 对照目标：`deepseek/gitroomhq/postiz-app/design/acceptance.md`（SY1–SY22）与四个
> 核心域自己的验收表（A1–A6、S1–S6、D1–D8、C1–C7）。
> 实现：`plugins/postiz`（`@veren/postiz`）+ `plugins/postiz-bundle`。
> 最近一次运行：2026-11-06（第 2 轮），80 条单测/验收 spec 全绿；已装进稳定测试节点
> `deepseek/.dsh` 并在启动记录里观察到 `state: 'active'`。

> 界面各屏现状与截图（含评审结论）：[postiz-ui-review.cn.md](postiz-ui-review.cn.md)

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
| **市场真机（MKT1–MKT3）** | 发布 `postiz`、`postiz-ui`、`postiz-bundle` 与 `effects` 于 `0.1.0`；`market:build` 写出 18 个插件 / 0 个失败源，`market:deploy` 报 "deployed: https://market.veren.top/index.json (HTTP 200)"；公网索引显示该组合包，分类 `automation`、标签 `official`、版本 `0.1.0`、来源 npm。按包名从 registry 装进稳定节点成功，网关正常，面板走查仍 14/14。 |
| **面板真机（SY15–SY17/SY22）** | `node plugins/postiz-bundle/scripts/verify-panel.mjs <stable-entry-url>` → `SUMMARY 14/14 passed`：侧栏入口、标题、徽标 `共 12 条`、12 个行按钮与徽标一致、行内字段、布局容纳、键盘提示、行可聚焦、无 console error、新建对话框开/Esc 关、详情开/Esc 关。截图：[postiz-panel.png](evidence/postiz-panel.png)。同一次走查抓到并推动了渠道段压行的布局缺陷修复。 |
| **生成真机（G1）** | `POST /postiz/api/assistant/generate {topic, channelIdentifiers:['int-a'], variants:3}` 返回 7 行 SSE（3 条 `chunk`、3 条 `candidate`、1 条 `done`）；随后 `GET /postiz/api/assistant/quota` 报 `used: 3, limit: 20000`，同一节点日历仍有 12 行。 |
| **组织协作真机（W1/W2）** | `POST /postiz/api/member-invite {email:'member@example.test'}` 返回 `INVITED` 成员且 `mailSent: true`；同一调用再来一次返回 `422`「该邮箱已是本组织成员（当前状态：INVITED），无需重复邀请」；`GET /postiz/api/members` 每个邮箱只有一行。 |
| **订阅源规则真机（T1/T2）** | `POST /postiz/api/autopost {feedUrl:'https://hnrss.org/newest?count=2&description=0', channelIds:[…], useNextSlot:false}` 后，第一次 `POST /postiz/api/autopost-run` 返回 `created: [g-p-…, g-p-…]`（两个内容组），第二次返回 `created: []`、`skipped: [https://news.ycombinator.com/item?id=…, …]`。另一条长摘要订阅源的规则则把复核拒绝记进 `lastError` 且不生成内容——自动化路径不绕过复核。 |
| **计费/防护真机（P4/T5）** | 本部署没有支付方凭据，`GET /postiz/api/calendar` 的 `quota` 呈现 `{plan: ULTIMATE, limit: 100}`（auto 计费）；`POST /postiz/api/webhook {url:'http://192.168.1.20/hook'}` 返回 `422 VALIDATION_FAILED`「不允许把 Webhook 指向内网/本机地址（192.168.x.x 段）」，且不写入端点。 |
| **指标真机（N1–N4）** | 运行中的节点上 `GET /postiz/api/analytics?channelId=…&days=7` 返回两条序列（`impressions`、`followers`），各 7 个按日点并带 `percentageChange`；`days=500` 被夹到 `days: 90` 且 90 个点；未知渠道返回 `404 CHANNEL_NOT_FOUND`。 |
| **媒体真机（SY20）** | `POST /postiz/api/media {name, type:'image', fileSize}` 返回 `status: processing` 与 `path`；转码作业把它变成 `ready` 并补缩略图；带该 `media` 路径的提交被接受；`POST /postiz/api/media-delete` 之后同样的提交返回 `422 MEDIA_INVALID`（"已删除，请重新上传"），而同一引用以 `draft` 提交仍成功（草稿可存、投递不可）。 |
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
| MKT1 包已发布 | `@veren/postiz@0.1.0`、`@veren/postiz-ui@0.1.0`、`@veren/postiz-bundle@0.1.0` 与运行时依赖 `@veren/effects@0.1.0` 已在 `https://npm.veren.top/` 上线 | `npm view … --registry`、发布日志 |
| MKT2 市场索引列出本组合包 | 生成的索引（以及部署后的 `https://market.veren.top/index.json`，HTTP 200）列出 `@veren/postiz-bundle`，中英标题/简介、`metadata.category: automation`、`labels: [official]`、`versions: [{version: 0.1.0, source: npm …}]` | `pnpm market:build`、`pnpm market:deploy`、公网索引抓取 |
| MKT3 可从 registry 安装 | 移除本地 tarball 安装后执行 `dsh plugin --profile web add @veren/postiz-bundle`，整条依赖闭包从 registry 解析（无需 `file:` 改写）；重启后网关正常（`calendar` 12 行），真机面板走查仍 14/14 | 安装日志、节点检查、走查 |
| SY15 面板读真实网关 | 真浏览器（系统 Edge，Playwright Core 无头）里点侧栏「内容排期」打开面板：标题、副标题与键盘提示都在，徽标数与行按钮数一致，每行都有时刻/渠道/正文——数据全部来自 `/postiz/api/calendar` 的实时读取 | `plugins/postiz-bundle/scripts/verify-panel.mjs`（14/14）、`docs/evidence/postiz-panel.png` |
| SY16 页面布局容纳 | 列表不溢出自己的盒子，渠道段在最后一行之下。**这条检查正是走查抓到真缺陷后补的**：固定高度的 flex 页面里列表被 `flex-shrink` 压扁，渠道段画在最后几行上面。修在 `styles.ts`（`.pz-page > * { flex: 0 0 auto; }`），并由 `tests/rules.spec.ts` 与走查脚本双重锁住 | 走查、`tests/rules.spec.ts` |
| UI-设计令牌（第 17 轮） | 面板颜色与度量全部收敛到一层 `--pz-*` 语义变量，绑定宿主真实 `--dsw-alias-*`；修掉了此前 14 个**本主题不存在**的变量（`label-tertiary`/`bg-l1`/`dsw-font-*` 等静默失效） | `research/postiz/ui-research.md`、`docs/evidence/postiz-analytics.png` / `-dark.png` |
| UI-排版与层级 | 24/32 标题、16/24 区块、14/20 正文、12/18 辅助；4px 网格；卡片 12 圆角 + 一层抬升阴影、输入 8、胶囊 999；状态=色点+文字+底（不只靠颜色）；焦点环 2px/偏移 2px；reduced-motion 全降级 | 走查截图（亮/暗）、`tests/rules.spec.ts` |
| UI-周视图（第 18 轮） | 日历新增「列表 / 周视图」切换：7 列 = 7 天（UTC 周一为一周之始），列内按发布时刻排卡，卡片带左色条（状态）与时刻，点击打开同一条详情；支持上一周/下一周/本周，今天列高亮；`mode` 与 `week` 写进 URL | `docs/evidence/postiz-week.png`、`tests/week.spec.ts`（6 条） |
| UI-拖拽改期（第 19 轮，PG5） | 周视图卡片可拖到另一列改期：保留原时分秒、网关真实改期、卡片落到目标列；拦截改期接口时失败句子就地显示且卡片留在原列（回弹）；900px 窄屏仍可拖；已发布内容拖拽改为打开改期对话框（重发必须显式勾选），绝不让一次拖拽悄悄重投 | `verify-week-drag.mjs` 8/8、`docs/evidence/postiz-week-drag.png` |
| UI-指标空态与评审闭环（第 28 轮） | ① 指标页空序列渲染为「标题 + 原因 + 排查步骤」的空态，并在数据加载后显示「数据读于 08:05（本机时间）」；② 新增双语文档 `docs/postiz-ui-review.md` / `.cn.md`：九张评审截图 + 每屏"评审发现与改动" + 断言脚本索引，并从验收表反向链接，形成「设计 → 截图 → 验收」闭环 | `verify-ui-polish.mjs` 19/19、`docs/postiz-ui-review.cn.md` || UI-列表分组与周视图空列（第 27 轮） | ① 列表按**今天 / 本周（接下来 7 天）/ 更早**分段（纯函数 `listGroupsOf` 有单测，行仍持有原下标，方向键语义不变）；② 周视图空列显示「空闲 + ＋在这天新建」，点击打开新建弹窗且**预填该天本地 09:00**（实测 `2026-11-02T09:00`）；③ 棋盘上方常驻拖拽提示「把卡片拖到另一天即可改期；键盘可用 ⋯ → 移动到此日」 | `verify-ui-polish.mjs` 18/18、`tests/list-groups.spec.ts`、`docs/evidence/ui-review/{01,03}*.png` |
| UI-媒体页与加载骨架（第 26 轮） | ① 媒体卡：删除改为右上角图标（实测在卡片右缘、且位于中线以上，带 `aria-label`），大小用人类可读单位（1024 → `1.0 KB`，`formatBytes` 有单测），入库表单下方明说"只登记素材信息（名称/类型/大小）"；② 空态升级为「标题 + 一句话 + 步骤」；③ 列表/指标/媒体的加载态改成**骨架块**（慢网拦截 `/media` 时实测出现 3 张骨架卡） | `verify-media.mjs` 10/10、`tests/format-bytes.spec.ts`、`docs/evidence/postiz-media.png` |
| UI-设置卡片与深色分层（第 25 轮） | ① 设置页四个分区各自一张卡（标题 + 一句用途 + 内容），密钥行显示完整 hint 并有「复制 / 已复制」按钮（实测剪贴板内容与 hint 一致），Webhook 占位符改成 `https://example.com/hook`（不再整句被截断）；② 深色主题：卡片升一层（`layer-2`）、细线加强、三级文本提亮，实测卡片 `rgb(44,44,46)` 与页面 `rgb(21,21,23)` 亮度差 Δ23 | `verify-settings.mjs` 8/8、`docs/evidence/postiz-settings.png`、`postiz-settings-dark.png`、`ui-review/07-settings.png`、`08-calendar-dark.png` |
| UI-密度与动作分层（第 24 轮） | ① 三步上手可折叠（默认展开给新人，收起状态记在本地存储、刷新后仍记得），熟手不再每天滚过教学；② 列表行改为**正文优先**（14px/600，时间与状态降到次行）；③ 详情动作分区：改期独占主操作行，删除在分隔线下方、危险色（`rgb(236,19,19)`）、仍需二次确认；④ 指标页换成**真折线 SVG**（7 点）+ 环比方向符号（↑/↓/→，不只靠颜色）+ "对比上 N 天"，删掉与 KPI 复读的表格 | `verify-ui-polish.mjs` 14/14、`docs/evidence/postiz-polish.png`、`ui-review/{01,02,05}*.png` |
| UI-本地时间与新建弹窗（第 23 轮） | ① 列表/详情/周卡一律用**本地时间**：相对说法（今天 18:42 / 明天 09:00 / 周五 09:00），UTC 作次行（详情还标时区名）；周视图按**本地日**分组、拖拽保留本地时分；② 新建弹窗正文 178px、发布时间换成本地 `datetime-local` 选择器 + 快捷项（一小时后/明天 9:00/下周一 9:00），备注行同时说明本地时区与网关收到的 UTC，不再要求手打 ISO | `verify-compose.mjs` 10/10、`tests/time-local.spec.ts`（7 条）、`tests/week.spec.ts`、`docs/evidence/ui-review/{01,02,04}*.png` |
| UI-评审修复（第 22 轮） | ① 周视图详情改**浮层**，七列不再被挤窄（实测列宽 ≥ 148px；此前并排时约 95px、文字逐字换行）；② 详情「发布链接」渲染为可点的「打开原帖 ↗」（空值整行不渲染，不再出现只有标签没有值的行）；③ 媒体列表在服务端过滤软删素材（`listMediaOf` + 单测），已删素材不再出现，占位 alt「??」也不再展示 | `verify-week-drag.mjs` 12/12、`docs/evidence/ui-review/03-week-view.png`、`02-calendar-detail.png`、`06-media.png` |
| UI-删除内容（第 21 轮） | 详情卡新增「删除这条内容」：点一次先展开确认条（说明"已发到平台的帖子不会撤回、历史仍保留"），确认后调 `POST /postiz/api/post-delete` 软删整组并撤销作业，列表里消失、详情关闭、顶部留一句"已删除，历史记录仍保留"；重复删除同组得到 404 `POST_NOT_FOUND`，缺 `rootPostId` 得到 422 `VALIDATION_FAILED`（不是 500） | `verify-delete.mjs` 8/8、`docs/evidence/postiz-detail-delete.png` |
| UI-窄屏与稳定性（第 20 轮） | 900px 下棋盘仍是七列、可横向滚动、面板不溢出；该宽度下的改期用卡片菜单验收（Playwright 合成拖拽在改视口后偶发不投递 drop，桌面宽度拖拽已单独断言）；真机崩溃根因记录：多实例并发启动时 `.credentials.yaml` 写锁超时 → 启动失败，清理陈旧 `.lock` 并只留单实例后稳定 | `verify-week-drag.mjs` 9/9 |
| UI-键盘等价入口（第 20 轮） | 周视图每张卡带「移动到此日」按钮：Tab 聚焦 → Enter 展开 7 天 → Enter 选中，走与拖拽同一个处理函数（保留时分秒；已发布走改期对话框）；当前天按钮禁用；键盘操作绝不重投已发布内容 | `verify-week-keyboard.mjs` 9/9、`docs/evidence/postiz-week-keyboard.png` |
| UI-媒体卡片 | 媒体页从表格改为卡片网格：名称、类型（图片/视频）、大小、日期、状态徽标、删除；保留入库表单 | `docs/evidence/postiz-media.png` |
| UI-指标页 KPI | 每个指标一张 KPI 卡（最新值、环比、纯 CSS 迷你柱状图），下方表格下钻；不引入图表库 | `docs/evidence/postiz-analytics.png` |
| PG-页面清单 | 设计稿 pages.md 的页面在宿主侧全部在册：日历、详情、指标、媒体、设置、预览、账单、智能体（8 个 `/apps/postiz/*` 页面，各自挂载对应工具组与首屏真身） | `tests/composition.spec.ts` |
| PG-面板四页 | 面板内四个页面（日历/指标/媒体/设置）各有说明、四态与真实数据；指标页给序列与环比、空序列如实呈现；媒体页给名册/处理状态/入库/软删；设置页给渠道与配额、成员、接口密钥、Webhook 四个独立分区 | 真机走查 11/11、`docs/evidence/postiz-pages.png` |
| PG1 URL 状态恢复 | 标签、渠道、天数、页码、状态筛选全部写进查询参数；非法值回落并在 URL 修正；刷新后恢复同一视图；筛选变化重置页码，搜索只改词不重置 | `tests/view-state.spec.ts`（7 条）、走查「a reload restores the same tab」 |
| PG2 前进后退 | 切换标签与筛选用 push、搜索用 replace；后退回到上一个标签（走查实测） | 走查「back restores the previous tab」 |
| PG3 断网打开指标页 | 拦截 `/postiz/api/analytics` 后指标页显示失败态（可读的一句话）而不是悬挂，渠道与范围选择保留 | 走查「a broken metrics read shows a failure」 |
| PG4 只读与角色 | 本部署单组织、无平台运营角色：账单页与设置页的分区对所有人只读或可写由网关裁决，未实现"成员只读"矩阵 | 记为偏离（无角色主体） |
| UX1 上手可读（第 15 轮） | 页头直接写清"这个页面做什么 + 三步上手"（接渠道 → 写内容选时刻 → 到点自动发布），区块有标题与说明（内容组 / 渠道与配额），渠道四个动作带悬停解释，空态给同样的三步指引，快捷键行有"快捷键"标签 | 走查脚本 16/16、截图 `docs/evidence/postiz-panel.png` |
| SY17 面板交互 | 新建内容对话框打开、Esc 关闭；点行打开详情、Esc 关闭；首行可获得键盘焦点——走查**不点新建也不点改期**，不写任何存储 | 走查 |
| SY22 面板干净加载 | 客户端模块在真实宿主里注册，全程无 console error / page error（走查期间抓浏览器控制台） | 走查 |
| G1 生成流 | 有额度时 `POST /postiz/api/assistant/generate` 依次流式返回 chunk、每个候选一条、最后 `done`，本周期用量按候选数增长 | `tests/assistant.spec.ts`、真机 |
| G2 额度用尽 | 本周期用量已达上限时只返回一条 `error` 事件（`AI_QUOTA_EXCEEDED`）并结束——不产生候选、不再增长用量 | `tests/assistant.spec.ts` |
| G3 模型中断 | 模型失败时以 `error` 事件（`GENERATION_FAILED`）收尾并记日志；迭代正常结束，不悬挂 | `tests/assistant.spec.ts` |
| G4 生成内容同复核 | 超长生成候选走正常提交路径同样被复核拒绝（`VALIDATION_FAILED`），不落库、不进队列 | `tests/assistant.spec.ts` |
| 生成主体防护 | 缺组织的请求在写用量**之前**就被拒绝；空主体的用量行会让存储域在下次启动时拒绝打开（真机上发现、已修、已加回归锁） | `tests/assistant.spec.ts` |
| W1 席位上限 | 单人档邀请第二名成员以 `QUOTA_EXCEEDED` 拒绝且成员列表不变；停用成员不占席位；团队档可邀请并发出邀请信 | `tests/workspace.spec.ts` |
| W2 重复邀请 | 同邮箱再次邀请返回冲突并带当前状态（如 `INVITED`），不产生第二条成员关系；邮箱按大小写不敏感比较 | `tests/workspace.spec.ts`、真机 |
| W4 评论锚点 | 锚定正文片段的评论在正文改写后仍在列表里，锚点标 `invalid` 并给出当前片段便于对照；引用片段与正文对不上的锚点在写入时就拒绝；无锚点评论标 `none`；解决/重开不删除评论 | `tests/workspace.spec.ts` |
| W3 切换组织 | 未实现 | 本部署是单组织（`main`），没有可切换的成员主体。如实记为偏离，不假装支持。 |
| T1 订阅源规则按条目生成 | 一次触发对两条条目各生成一个内容组，按规则排期（推荐时隙或当前时刻）并记录两个条目标识；自动发布内容 `creationMethod: AUTOPOST` | `tests/automation.spec.ts`、真机 |
| T2 再次触发只返回跳过 | 同一订阅源再跑不生成任何内容组，返回被跳过的条目标识；换一条规则仍会发布它自己的条目（去重按规则） | `tests/automation.spec.ts`、真机 |
| 订阅源/复核失败 | 订阅源取不到记 `lastError` 等下一轮；复核拒绝**不写**去重标记（下一轮重试），并把逐渠道拒绝并进 `lastError` | `tests/automation.spec.ts` |
| T5 Webhook 地址防护 | 回环、内网、链路本地、`*.internal`/`*.local` 或非 http(s) 地址在**保存时**即拒绝，句子点名具体网段；公网地址照常保存并投递 | `tests/billing-guard.spec.ts`、真机 |
| P2 内容组月上限 | 按"当月创建的组"计数（同组多行算一组）；超过档位上限时提交以 `QUOTA_EXCEEDED` 拒绝并说明上限，已排队内容不受影响 | `tests/billing-guard.spec.ts` |
| P4 自建计费 | 没有支付方密钥时（`billing.mode: auto`，缺省）档位呈现为 `ULTIMATE` 且跳过配额判定；`configured` 恢复按档位判定 | `tests/billing-guard.spec.ts`、真机 |
| N1 渠道指标 | 每个指标一条序列，每天一个点（缺数据的日子补 0，不留空档），并带环比变化率；同一渠道与天数永远得到同一序列 | `tests/analytics.spec.ts` |
| N2 先续期再读取 | 令牌在 5 分钟窗口内先续期（`renewed: true`）；续期被拒返回空序列并把渠道留在 `REFRESH_NEEDED` | `tests/analytics.spec.ts` |
| N3 不支持 / 取数失败 | 渠道不声明指标能力返回空序列；平台取数失败返回空并记警告——指标缺失绝不被说成发布失败 | `tests/analytics.spec.ts` |
| N4 范围处理 | 天数夹取在 1..90（缺省 7）；基数为 0 时变化率给 0，不假装百分比 | `tests/analytics.spec.ts` |
| SY9 三天重复链（活链） | 部分验证 | 等待算法、每次发生的键与独立登记都已单测；跨天的活链需要真实时钟跑数天。 |
| SY12 切换主体 | 尚不适用 | 固定单组织（`main`），成员关系未接到主体。 |
| SY15 页面四态 | 部分 | 页面如实渲染（空正文 + 首屏消息）；浏览器侧四态 UI 现由 `postiz-ui` 交付并单测，见上表。 |
| SY16/SY17/SY22 键盘、布局、降级动效 | 已实现、待真机走查 | 代码与规则锁在 `plugins/postiz-ui`，浏览器视觉/交互走查仍待做。 |
| SY18 公开接口限流 | 已在真机验证 | `/postiz/api/public/v1` 下：`limitPerMinute: 3` 的钥匙前三次 200，第四次 `429 RATE_LIMITED` 且带 `retry-after: 60` 与 `details.retryAfterSeconds`；同一窗口内第二把钥匙仍 200（按 key 分桶）；注销后 401；密钥列表只回显 8 位提示，库里只有 SHA-256。单测锁在 `tests/public-api.spec.ts`。 |
| ~~SY18 公开接口限流~~（旧记录） | | 对外/公开接口层（API Key、按 key 的分桶、`429` + `Retry-After`）未建；`/postiz/api` 网关是面板自己的同源面，尚无 key 身份。 |
| SY20 媒体处理失败 | 已实现（M1–M4）并真机验证 | 媒体库顺序是"先登记 → 再落对象 → 再转码"：落盘失败把记录回滚为 `error` 并带原因（M2）；转码失败保留记录、只影响可用性，草稿照存档（M3）；只有 `ready` 素材能投递——处理中/失败/已删/未知引用一律按渠道拒绝并点名（`MEDIA_INVALID`）。删除是软删：已发布内容与平台副本不受影响（M4）。证据：`tests/media.spec.ts`；真机：入库 → `processing` → `ready`（带缩略图），带该素材提交成功，删除后提交 `422 MEDIA_INVALID … 已删除`，同一引用存草稿成功。 |
| ~~SY20 媒体处理失败~~（旧记录） | | 媒体规则已按渠道校验（越界即按渠道 `MEDIA_INVALID` 拒绝）且草稿仍可保存；上传/处理流水线本身（缩略图、重试、回滚记录）未建。 |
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
