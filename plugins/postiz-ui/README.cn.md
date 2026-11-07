# @veren/postiz-ui

跨渠道内容排期的 **Web 面板**：一个以插件命名的侧栏入口，以及一个列出
[`@veren/postiz`](../postiz/README.cn.md) 存储的内容组、打开某个内容组详情、改期、新建内容、
管理渠道的页面。

当人想自己操作排期、而不是让模型代劳时使用它。headless、ACP 或 SDK profile 下请跳过——那里没有浏览器
渲染它，而宿主包的 `postiz__*` 工具已经覆盖了全部操作。

## 它是什么

一个 Loader 行，带浏览器半边。Node 半边是空的；它存在，是为了让 Web 应用能发现浏览器模块（客户端模块系统
扫描活跃 Loader 行的 `dsh.client` 清单）。

本包不声明 `dsh.bundle.patch`，因此单独安装只增加一条依赖、不产生 Loader 行。需要由
`@veren/postiz-bundle` 的 patch 插入这一行，就像它插入宿主那一行一样：

```yaml
- insert:
    - id: postiz-ui
      name: '@veren/postiz-ui'
```

然后刷新页面。删掉这一行即移除侧栏入口与页面；已排期的内容不受影响。

## 页面怎么用

- **列表** —— 内容组按发布时刻从早到晚排列。每行展示时刻（UTC）、渠道、四态徽标（草稿 / 待发布 /
  已发布 / 失败）、正文预览，以及有失败时的失败原因。
- **详情** —— 点行（或在该行按 Enter）打开详情面板：完整正文、状态、时刻、发布链接、重复间隔、内容组编号，
  以及两个动作——改期，或关闭。
- **改期** —— 对话框按网关自己的形式编辑 UTC 时刻（`YYYY-MM-DDTHH:mm:ssZ`），提交 `action: schedule`。
  已发布的行会显式询问是否要重新投递；那个复选框是唯一的重发方式。网关的拒绝会在对话框内**原样**展示。
- **新建内容** —— 正文、一个或多个渠道、意图（草稿 / 排期 / 立即）与时刻。提交调用
  `/postiz/api/submit`。
- **渠道** —— 每个渠道及其状态、发布时段、四个动作（停用 / 启用 / 断开 / 重连），以及本档配额
  （`used/limit`）。被拒绝的动作会把网关的句子留在屏幕上。

### 键盘

列表是一个焦点停靠点：`↑`/`↓` 移动停靠点，`Enter` 打开详情，`Esc` 关闭当前浮层，`r` 为已打开行打开
改期对话框，`n` 打开新建内容对话框。焦点在文本字段里时助记键不生效，因此在正文里敲一个「r」写下的就是一个
「r」。每个可聚焦控件都有可见的焦点环。

### 四态

加载、失败（带重试）、空（带「新建内容」出口）与正常，是同一个容器 `src/client/state.tsx` 的四条分支，
因此屏不会悄悄丢掉其中一个。

## 它如何读写

只用同源 HTTP。页面调用宿主包挂载的网关：

| 调用 | 含义 |
| --- | --- |
| `GET /postiz/api/calendar` | 行、渠道、配额 |
| `POST /postiz/api/reschedule` | 移动一个根帖，`action: 'schedule'` |
| `POST /postiz/api/submit` | 带意图与渠道提交新内容 |
| `POST /postiz/api/channel-action` | 停用 / 启用 / 断开 / 重连 |

每次答复都是网关的信封（`{ ok: true, data }` 或 `{ ok: false, error }`）。4xx/5xx 是**成功的响应**，
因此每次调用都先判 `response.ok` 再解析，并保留 `error.code` / `error.message`，让页面能显示网关自己的
句子。这里没有 Typert Remote：面板直接面向 HTTP 面，这也是它不需要宿主侧改动的原因。

## 主题与动效

样式表是一段注入的字符串（本包在客户端打包器之外构建，因此这里没有 `*.module.css` 编译器）。每个颜色都是
共享的 `--dsw-alias-*` token；样式表里没有任何字面颜色，因此跟随亮暗两套主题。在
`prefers-reduced-motion: reduce` 下，所有过渡与动画变成跳变。

文案双语（英文与简体中文），经客户端 locale 服务解析，因此跟随应用语言。

## 构建

`veren cli build` 会把本包判定为前端插件（它声明了 `dsh.client`）并运行 `npm run bundle`，产出两半：

```sh
pnpm --dir plugins/postiz-ui build
pnpm --dir plugins/postiz-ui typecheck
pnpm --dir plugins/postiz-ui test
```

`dist/index.js` 是空的 Node 行，`lib/client.js` 是包在 `window.__ModuleLoader__.load({ id, factory })`
信封里的浏览器模块。

## 模型体验（Model Experience）

无。面板不注册任何面向模型的工具、提示或消息；它只读写宿主服务已经持有的记录。这里没有任何东西进入模型请求，
因此没有 KV 缓存影响。

## 已知限制与后续工作

- 一行是一个内容**组**，而不是宿主按渠道展开后的每渠道行：发往三个渠道的内容组只显示它的根行，渠道列给出
  根行的渠道。按渠道展开是下一步。
- 没有实时刷新：页面在挂载、重试与每次写入后重读。宿主没有为日历发出被转发的变更事件，因此不做轮询。
- 允许对已发布行改期，并显式询问重发标志；该转换是否合法仍由网关裁决。
- 面板用一段注入的样式表而不是 CSS Module，因为它在客户端打包器之外构建，而 `*.module.css` 是由那个打包器
  编译的。

## 真机走查

`tests/rules.spec.ts` 锁的是"源码里允许出现什么"，但页面到底排得对不对只有真浏览器能回答。
证据脚本放在交付这两个包的组合包里：

```powershell
$key = ((Get-Content deepseek\.dsh\stable-entry.txt -Raw) -replace '.*apiKey=','').Trim()
node plugins/postiz-bundle/scripts/verify-panel.mjs "http://127.0.0.1:3080/?apiKey=$key"
```

它用系统 Edge（Playwright Core 无头）打开稳定节点，点侧栏「内容排期」，断言标题、徽标数与行
按钮数一致、行内字段、布局容纳、键盘提示、行可聚焦、控制台干净、新建对话框开/Esc 关、详情开/Esc
关。脚本是只读的：从不提交、改期或删除。截图落在 `docs/evidence/postiz-panel.png`。

**它已经抓到的问题**：固定高度的 flex 页面里，列表被 `flex-shrink` 压扁、溢出自己的盒子，渠道段
画在最后几行上面。修复就是 `.pz-page > * { flex: 0 0 auto; }` 这条规则，规则测试与走查脚本现在都
断言它。

## 四个页面

面板顶部是标签栏，四个页面共用同一份网关数据：

| 标签 | 内容 | 写操作 |
| --- | --- | --- |
| 日历 | 内容组按发布时刻排序、四态、详情、改期/重发/删除 | 有 |
| 指标 | 选渠道与 7/30/90 天，读按日序列与环比；空序列如实呈现为空态 | 无 |
| 媒体 | 素材名册、处理中/失败状态、入库（元数据）与软删 | 有 |
| 设置 | 渠道与配额、成员（邀请/停用）、接口密钥（新建/吊销）、Webhook（保存/删除） | 有 |

视图状态写进 URL（`?tab=analytics&channel=…&range=30`）：切换标签与筛选用 push（可后退），
搜索用 replace；非法值回落到默认并在 URL 里修正，刷新与后退恢复同一视图。真机走查脚本
`plugins/postiz-bundle/scripts/verify-pages.mjs` 断言这些行为，截图在
`docs/evidence/postiz-pages.png`。

## 设计令牌与视觉规范

- 颜色与度量全部收敛在 `styles.ts` 顶部的 `--pz-*` 层，绑定宿主真实存在的
  `--dsw-alias-*` 令牌（`bg-base` / `bg-layer-1` / `bg-layer-2` / `bg-overlay` / `border-l1` /
  `border-l2` / `brand-primary` / `label-primary` / `label-secondary` / `state-success|warn|error|idle`）。
  **不要直接引用其它 `--dsw-*` 名字**：本主题没有定义的那些（如 `--dsw-alias-label-tertiary`、
  `--dsw-font-xxs-12-font-size`）会静默失效，面板就会发平——第 17 轮修掉了 14 个这样的引用。
- 排版：标题 24/32、区块 16/24、正文 14/20、辅助 12/18；数字 `tabular-nums`；字重 600/500/400。
- 间距按 4px 网格（卡片内 16、卡片间 12、区块间 24、页面 24）；卡片圆角 12、输入 8、胶囊 999。
- 状态永远"色点 + 文字 + 12% 同色底"，不只靠颜色；`:focus-visible` 统一 2px 主色环、偏移 2px；
  `prefers-reduced-motion` 下所有过渡与动画降为跳变。
- 指标页用 KPI 卡 + 纯 CSS 迷你柱状图，不引入图表库。

设计参考与决策记录：`research/postiz/ui-research.md`；截图：`docs/evidence/postiz-analytics.png`
（亮）与 `postiz-analytics-dark.png`（暗）。
