# @veren/economy-ui

Veren 客户端插件，实现经济设计的一个主面板与一个侧栏入口，页签覆盖首页、任务、市场、生产工作区、钱包与已发布参数。

适用场景：人需要在 Web GUI 里查看并操作经济——比较奖励与成本、发布与接取任务、购买带版本的授权、观察生产单
走过审核、并排读 VC 与模型 token 限额。不适用场景：经济只由页面会话或模型工具驱动；两种情况下的规则都归宿主
服务（`@veren/economy`）。

## 注册内容

- `main`（键 `economy`）：`EconomyPanel`，页签为首页 / 任务 / 市场 / 生产 / 钱包 / 政策。
- `sidebar.panellist`（id `economy`，order 24）：打开面板的入口。
- 本地化命名空间 `economy`：中英词典，键完全一致。
- 一个注入的 `<style>`：面板样式表，只用 DSH `--dsw-*` 令牌，无字面颜色。

## 数据接缝

面板读取宿主服务挂载的同一套 JSON API `/economy/api/*`：

| 屏幕 | 路由 |
| --- | --- |
| 首页 | `GET /overview` |
| 任务 | `GET /quests`、`GET /quests/:id`、`POST /quests`、`POST /quests/:id/claim`、`/deliver`、`/settle`、`/cancel` |
| 市场 | `GET /market`、`GET /market/:id/quote`、`POST /orders`、`GET /inventory` |
| 生产 | `GET /craft`、`POST /crafts`、`POST /crafts/:id/fund`、`/advance`、`/review` |
| 钱包 | `GET /wallet`、`POST /allowances`、`GET /inventory` |
| 政策 | `GET /policy`、`POST /policy` |

每个请求用身份请求头携带执行主体。请求头形态是「可信本地部署」的形状；有真实会话框架的宿主替换解析器
（`ActorDirectory.replace`）后面板无需改动。主体是面板记住的草稿，不是授权判定——一个请求被允许做什么由宿主决定。

## 状态与访问

- 加载态渲染 `progressbar` 并保持布局高度；失败态渲染带重试的 `role="alert"`；空结果渲染各屏幕自己的提示；
  正常态渲染数据。
- 页签是真正的 `tablist`（`role="tab"`、`aria-selected`、roving `tabIndex`），响应方向键与 Home/End。
- 切换执行主体会重置屏幕、丢弃上一个主体在途的响应（`EconomySource` 的序号守卫），并按主体重挂载屏幕，
  草稿不会跨主体泄漏。
- 选中主体后，面板的**以当前主体打开任务页**按钮会经部署的页面会话远端（`appHost/open`）打开
  `/apps/economy/quests/?personId=…&controllerId=…`，页面会话因此一开始就绑定到该人，其模型用量也归到该人。
  部署没有挂载该远端时，按钮如实显示「此部署没有可用的页面会话」，而不是静默失败。
- 主体区还会列出所有已开账户的身份（`GET /economy/api/identities`，只含 id，绝不含余额），运营者可以直接
  选中要查看的身份，不必手打不透明 id。缺身份返回 `ECON_IDENTITY_REQUIRED`，面板提示补全两个字段；真正的
  跨主体读取仍返回 `ECON_FORBIDDEN`。
- **全生态**页签是创始人视图：一屏只读展示全部账户与余额、任务状态计数、结算、市场规模、按人模型用量、
  发行/回收总量与已审计读取次数。它不需要执行主体，没有任何写控件，每次查看都向 `economy_operator_reads`
  追加审计行；部署可用 `operatorView: false` 关闭。
- 所有可见文案来自本地化词典；两种语言键完全一致。
- 动效只有一个过渡，在 `prefers-reduced-motion: reduce` 下坍缩为直接切换。

## 开发

```bash
pnpm install --filter @veren/economy-ui
pnpm --filter @veren/economy-ui typecheck
pnpm --filter @veren/economy-ui test
pnpm --filter @veren/economy-ui build   # dist/index.js（Node 行）+ lib/client.js（浏览器半边）
```

浏览器半边被包进模块加载器信封，因此 Web 应用从活跃 Loader 行发现它（包声明了 `dsh.client`）。
`lib/client.js` 与 `dist/` 是构建产物，不入库。

测试：`tests/source.spec.ts` 覆盖加载器、旧响应丢弃与拒绝码；`tests/panel.spec.tsx` 用 Testing Library 覆盖
四态、键盘页签与主体提交；`tests/styles.spec.ts` 覆盖令牌、减少动态与词典对等。

## 相关

- `@veren/economy` —— 宿主服务、账本、HTTP 面与页面会话工具。
- `docs/economy/` —— 设计：产品页面、组件契约、验收标准与证据。
