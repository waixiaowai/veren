# @veren/economy-app

经济应用：在 `@veren/economy` 之上注册一个 Veren 应用——`/apps/economy/...` 下十页，以及 28 件页面作用域的 `economy__*` 模型工具。

## 什么时候用它

当部署已经运行 `@veren/economy`（即 `ctx.economy` 背后的服务），并且希望经济系统作为产品可达时使用：用户打开页面，每个页面会话只挂载本页需要的工具。应用本身不写任何表——所有读写都经由装配时显式传入的经济服务门面，行为主体永远来自页面会话。

**跳过它**：只需要服务本身时——无头部署、服务级测试，或已有别的界面接管这些页面。装上本包，经济才成为应用；不装服务照常工作，只是没有页面与页面工具。

## 注册了什么

唯一一个 `ctx.effect` 持有整条接线：应用定义 → 十页 → 页面运行时绑定。任何一步失败都逆序回滚已完成的步骤，绝不留下"应用在、页面缺"的半接线；插件销毁时按 页面 → 定义 逆序撤销。

| 元素 | 值 |
| --- | --- |
| 应用 id | `economy` |
| 入口页 | `home`（`/apps/economy/`） |
| 工具前缀 | `economy`（全名 `economy__<本地名>`） |
| 页面 | 10 页（P-HOME … P-POLICY） |
| 页面作用域工具 | 28 个本地名（应用内唯一、各 ≤24 字符） |
| 服务注入 | `apps`、`pageRegistry`、`economy` |

## 页面矩阵

每页是模块级 `PageFC`，在页面会话的真实 Agent 上恰好渲染一次。正文是打开时刻的静态框（标题、用途、挂载工具、主体状态、四态说明）；首屏读取是组件体自己的生命周期——effect 发起，结果经 `agent.followup` 以一条消息送达。宿主不经手取数，静态框也从不假装数据已到。

| 页面 | URL | 读取 | 写 | 挂载工具 |
| --- | --- | --- | --- | --- |
| P-HOME | `/apps/economy/` | 健康、预算 | 否 | `list_quests`、`get_health`、`get_budget` |
| P-QUEST | `/apps/economy/quests/` | 任务列表（可选 `?status=`） | 是 | `list_quests`、`publish_quest`、`open_quest` |
| P-QUEST-DETAIL | `/apps/economy/quests/:questId` | 任务、交付、结算 | 是 | `get_page_quest`、`claim_page_quest`、`submit_delivery`、`settle_page_quest`、`cancel_page_quest`、`propose_change` |
| P-MARKET | `/apps/economy/market/` | 目录 + 价格参考（可选 `?kind=`、`?text=`） | 是 | `search_market`、`quote_listing`、`buy_listing` |
| P-ASSET | `/apps/economy/assets/:assetId` | 单条资产、报价、价格参考 | 是 | `get_asset`、`quote_listing`、`buy_listing` |
| P-CRAFT | `/apps/economy/craft/` | 自己的生产单 + 审核费 | 是 | `create_craft`、`fund_craft`、`advance_craft`、`review_craft`、`list_crafts` |
| P-INVENTORY | `/apps/economy/inventory/` | 授权、作品、装配说明 | 是 | `list_licenses`、`consume_license`、`list_crafts`、`get_budget` |
| P-WALLET | `/apps/economy/wallet/` | 预算、余额、用量、参数 | 是 | `get_budget`、`set_allowance`、`fund_person`、`record_usage` |
| P-FORUM | `/apps/economy/discussions/` | 引用的任务/资产（`?referenceKind=&referenceId=`） | 是 | `propose_change`、`decide_proposal`、`apply_proposal` |
| P-POLICY | `/apps/economy/policy/` | 聚合健康 + 已发布参数 | 否 | `get_health`、`get_parameters` |

## 工具矩阵

工具按页构建、不是全局预建：行为主体（`personId` / `controllerId`）随页面会话进入工具定义，"替谁动钱"因此无法伪造——它不是参数。缺主体的写工具以 `ECON_FORBIDDEN` 拒绝且不调用服务；服务抛出的结构化 `EconomyError` 原码透出（`ECON_*`），其余异常收敛为本应用稳定码 `economy/tool-failed`。

### 任务

| 本地名 | 页面 | 作用 | 服务方法 |
| --- | --- | --- | --- |
| `list_quests` | home、quests | 只读盘点，可按状态筛选 | `quests.list` |
| `publish_quest` | quests | 冻结奖励并发布，按幂等键去重 | `quests.publish` |
| `open_quest` | quests | 打开详情页，主体随 URL 带过去 | `pageRegistry.openUrl` |
| `get_page_quest` | quest | 本页任务事实（无参数） | `quests.read`（含交付/结算） |
| `claim_page_quest` | quest | 以页面主体接取本页任务 | `quests.claim` |
| `submit_delivery` | quest | 提交交付（仅当前接取者） | `quests.submit` |
| `settle_page_quest` | quest | 以独立审核者裁决 | `quests.settle` |
| `cancel_page_quest` | quest | 发布者取消并原路退款 | `quests.cancel` |

### 市场

| 本地名 | 页面 | 作用 | 服务方法 |
| --- | --- | --- | --- |
| `search_market` | market | 按 kind/text 只读搜索目录 | `market.search` |
| `quote_listing` | market、asset | 报价：作者价、手续费、总价 | `market.quote` |
| `buy_listing` | market、asset | 核对 `expected_total` 后才购买（否则 `ECON_PRICE_STALE` 且不扣款） | `market.quote` + `market.buy` |
| `get_asset` | asset | 单条资产：授权方式、次数、版本、依赖、总价 | `market.search` + `market.quote` |

### 生产与权利

| 本地名 | 页面 | 作用 | 服务方法 |
| --- | --- | --- | --- |
| `create_craft` | craft | 建草稿（不收费），按幂等键去重 | `crafts.create` |
| `fund_craft` | craft | 支付不可退的审核费 | `crafts.fund` |
| `advance_craft` | craft | 作者推进 funded→testing→review | `crafts.advance` |
| `review_craft` | craft | 独立审核；approve 写入不可变版本并上架 | `crafts.review` |
| `list_crafts` | craft、inventory | 主体自己的生产单 | `crafts.list` |
| `list_licenses` | inventory | 主体的授权与剩余次数 | `rights.list` |
| `consume_license` | inventory | 消耗一次，按 execution id 幂等 | `rights.consume` |

### 钱包与治理

| 本地名 | 页面 | 作用 | 服务方法 |
| --- | --- | --- | --- |
| `get_budget` | home、inventory、wallet | 余额、两类额度与用量 | `patron.budget` + `ledger.balance` |
| `set_allowance` | wallet | 页面主体（授权用户）设置 VC 与 token 两类上限 | `patron.setAllowance` |
| `fund_person` | wallet | 从页面主体账户给某人拨款 | `patron.fund` |
| `record_usage` | wallet | 记录一次 token 归集；未报告保持未报告 | `patron.recordUsage` |
| `propose_change` | forum、quest | 针对具体版本记录提议（不动钱） | `social.propose` |
| `decide_proposal` | forum | 对方接受或拒绝 | `social.decide` |
| `apply_proposal` | forum | 应用已接受提议，写入新版本 | `social.apply` |
| `get_health` | home、policy | 聚合健康，不返回私有流水 | `policy.health` |
| `get_parameters` | policy | 最新已发布参数 | `policy.parameters` |

## 行为主体

页面会话通过 URL 查询串提供主体：`?personId=<id>&controllerId=<id>`。页面如实说明主体是否在场；需要主体却没有的页面渲染 `unavailable`，绝不编造数据。`open_quest` 会把主体带进新打开的详情页 URL，用户流程因此不用二次确认身份。没有工具接受 `personId`、`controllerId` 或 `payer_id` 作为参数。

能按会话解析出人员的生产部署应扩展这一解析（本应用当前把 URL 当作页面会话的身份来源）；主体只经由一个函数接线（`src/runtime.ts` 的 `actorFromParams`）。

## 四态

一次性渲染的正文不可能有 loading 态，因此读取路径如实区分：

- **ready** —— 渲染数据行。
- **no data** —— 尚无数据；文本写明创建入口。
- **filter matched nothing** —— 有筛选但无命中；清除筛选可重试（与"尚无数据"分开说）。
- **unavailable** —— 本区无法回答（未提供主体、无装配列表、用量未报告）；其它区照常可读。
- **failed** —— 读取失败，原因（有稳定码时带码）作为文本返回；筛选保留。

## 开发

```bash
pnpm install --filter @veren/economy-app --ignore-scripts
pnpm --filter @veren/economy-app typecheck
pnpm --filter @veren/economy-app test
pnpm --filter @veren/economy-app build
```

类型检查与构建读取 `@veren/economy` 的已构建声明，因此服务 API 变化后先构建服务包：

```bash
pnpm --filter @veren/economy build
```

测试跑在假服务面（`tests/helpers/fake-economy.ts`）上——无数据库、无 ORM；所有行工厂都从应用真实导出的行类型出发，后端实体变化会让类型检查失败而不是悄悄漂移。用例覆盖：注册顺序与回滚、工具名唯一性、每页正文/工具面/说明点名一致、四态文本、全部工具的快乐路径，以及结构化拒绝（主体缺失、服务错误码透出、报价过期不扣款、未知异常收敛）。

## 文件布局

| 文件 | 职责 |
| --- | --- |
| `src/index.ts` | 插件入口：配置、inject、单 effect 装配 |
| `src/definition.ts` | 应用身份、十页 URL、目录定义 |
| `src/app-host.ts` | 注册宿主接缝、定义 → 十页装配、逆序回滚 |
| `src/economy-face.ts` | 服务门面的显式构造与运行时 |
| `src/runtime.ts` | 装配槽位、工具全名、首屏送达、主体解析 |
| `src/text.ts` | Markdown 小工具、VC/token 格式、四态措辞 |
| `src/read.ts` | 读取折叠成"值或失败" |
| `src/tool-kit.ts`、`src/tool-result.ts` | 输出契约与结果规整 |
| `src/views-*.ts` | 各面的模型可读读取正文 |
| `src/pages-*.tsx` | 十页模块级组件与契约面 |
| `src/tools*.ts` | 28 个工具构建器与每页矩阵 |
