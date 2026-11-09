---
title: 实施说明与验收证据
description: 已落地的三个包、激活方式、不变量与每条验收准则对应的可执行用例。
sidebar:
  order: 27
  label: 实施与证据
draft: false
lastUpdated: 2026-11-08
---

## 1. Packages

经济以六个职责单一的单元落地，全部通过 `@veren/orm` 的实体层落库，没有第二套存储；宿主服务、页面与浏览器界面分属三层，彼此只经服务面、页面注册面与 HTTP 面相连。

| 包 | 职责 | 关键事实 |
| --- | --- | --- |
| `packages/economy-domain` | 纯词汇与规则 | 品牌化 id、错误表、四张状态机、整数 VC 算术、余额不变量、权限谓词、token 四桶；无 Cordis、无存储、无时钟 |
| `packages/economy-store` | 表形状 | 27 张表，幂等唯一约束（交易业务键、任务键、订单键、生产单键、批准键、消费执行 id、每任务唯一结算、每订单唯一授权、候选能力版本、试验键、生态位键、探索键、会话绑定主键、运营者读取审计） |
| `plugins/economy` | 编排、服务与 HTTP 面 | `ctx.economy`：账本、托管、任务、结算、市场、权利、生产、目录、装配、政策、用户、协商、进化与连接器；注入 `ctx.verenOrm`，不另开连接；宿主有 `webServer` 时挂 `/economy/api/*` |
| `plugins/economy-app` | 页面与模型工具 | 十页 `P-HOME`…`P-POLICY`，页面唯一职责是渲染打开时的静态帧并把读取结果作为一条跟进消息送回；28 个页面作用域工具，全名 `<appId>__<local>`，页面只挂自己那条工具表 |
| `plugins/economy-ui` | 浏览器面板 | 一个主面板加侧栏入口，页签覆盖首页/任务/市场/生产/钱包/政策；四态、键盘页签、双语词典、减少动态降级；读 `/economy/api/*` |
| `plugins/economy-bundle` | 组合包 | 仅配置：插入 ORM 连接、`economy`、`economy-app`、`economy-ui` 四行；依赖 `@veren/app-host-bundle` 取得框架行，绝不重插框架行 |

服务优先使用宿主的共享 `verenOrm` 数据源：嵌入部署（宿主测试、其他组合包）用它构造数据源并注册 `ECONOMY_ENTITIES`，经济写入因此与部署其余部分同一事务范围。profile 安装做不到这一点——它的 ORM 行是 YAML，只能声明驱动选项，不能声明 ORM 在 `initialize()` 时固定元数据所需的实体对象——因此服务这时自己打开 `databaseFile`（默认 `economy.sqlite`，有 `DSH_HOME` 时按它解析）并拥有该连接的生命周期；两张表集因此不会分叉。`autoSync` 打开时执行一次 ORM schema 差集；生产库通常关闭它并走迁移。HTTP 面在宿主提供 `webServer` 时才挂载，无界面部署只跑服务与页面会话。

## 2. Activation

```ts
const source = new DataSource({ type: 'sqlite', entities: [...ECONOMY_ENTITIES], synchronize: true })
ctx.plugin(ormPlugin, { dataSource: source, autoInitialize: true })
ctx.plugin(EconomyPlugin, { marketFeeBps: 200 })

await ctx.economy.ledger.grantStarter({ personId, controllerId })
const quest = await ctx.economy.quests.publish({ publisher, title, acceptance, reward, idempotencyKey })
```

所有写路径经过同一条 FIFO 事务链：两个并发的资金决策不会交错成「事务中不能开启事务」，后一个会看到前一个已提交的结果。这正是账本幂等的运行时前提。

组合包安装后不需要手工拼行：`cordis.patch.yml` 先插 `veren-orm`（`economy.sqlite`），再按依赖顺序插 `economy`、`economy-app`、`economy-ui`；框架行由 `@veren/app-host-bundle` 作为依赖带入。页面会话通过 URL query 携带 `personId`/`controllerId`，浏览器面板通过身份请求头发送同一对值——基线部署信任本地请求头，有真实会话框架的宿主替换 `ActorDirectory.replace` 即可，服务与面板都不改。

## 3. HTTP Surface

宿主有 `webServer` 时，服务挂载 `/economy/api/*`，一张路由表就是全部操作面：

| 路由 | 操作 |
| --- | --- |
| `GET /overview`、`GET /quests`、`GET /quests/:id` | 首页聚合、任务列表、任务详情（含交付与结算） |
| `POST /quests`、`POST /quests/:id/claim`、`/deliver`、`/settle`、`/cancel` | 发布、接取、交付、裁决、取消 |
| `GET /market`、`GET /market/:id/quote`、`POST /orders` | 搜索、报价、购买固定版本 |
| `GET /inventory`、`POST /mounts` | 授权列表、装配 |
| `GET /wallet`、`POST /allowances`、`POST /allowances/decide`、`POST /fund` | 预算、额度、批准、拨款 |
| `GET /craft`、`POST /crafts`、`POST /crafts/:id/fund`、`/advance`、`/review` | 生产单全流程 |
| `GET /policy`、`POST /policy` | 参数与健康 |
| `GET /evolution`、`POST /evolution/candidates`、`POST /discussions` | 复用排序、候选提出、协商提议 |

身份来自请求头（`x-economy-actor`、`x-economy-controller`），私读校验主体一致：读取他人钱包返回 `ECON_FORBIDDEN`，不会因请求体写谁的名字就变成谁。结构化拒绝以状态码加稳定错误码返回，浏览器与页面会话看到同一套词汇。

## 4. Invariants And Their Evidence

| 不变量 | 实现位置 | 用例 |
| --- | --- | --- |
| 金额只能是正整数，余额永不为负 | `economy-domain/amount.ts`、`ledger.ts` | `packages/economy-domain/tests/amount.spec.ts` |
| 每笔交易借贷平衡，只有发行不平衡且有独立种类 | `plugins/economy/src/ledger.ts` | `packages/economy-domain/tests/ledger.spec.ts` |
| 一个业务键一个结果，重试不产生第二个副作用 | `ledger.ts`、各表唯一约束 | `plugins/economy/tests/ledger.spec.ts` |
| 每任务至多一个终局结算 | `settlement.ts`、`economy_settlements.quest_id` 唯一 | `plugins/economy/tests/quest-flow.spec.ts` |
| 发布先冻结再公开，公开失败即解冻 | `quests.ts` 三步发布与补偿 | `plugins/economy/tests/quest-flow.spec.ts` |
| 只有接取者能交付，有冲突者不能验收 | `economy-domain/access.ts`、`settlement.ts` | `plugins/economy/tests/quest-flow.spec.ts` |
| 购买快照价格与固定版本，付款与授权分两步可恢复 | `market.ts`、`economy_orders`、`economy_licenses` | `plugins/economy/tests/market.spec.ts` |
| 次数型授权按执行 id 幂等消耗 | `rights.ts`、`economy_consumptions.execution_id` 唯一 | `plugins/economy/tests/market.spec.ts` |
| 缺道具依赖的技能拒绝装配，并点明原因 | `mount.ts`、`economy-domain/access.ts` | `plugins/economy/tests/market.spec.ts` |
| 被拒的生产保留草稿，只消耗审核费 | `craft.ts` | `plugins/economy/tests/craft.spec.ts` |
| 关联交易不进入价格参考 | `catalog.ts` | `plugins/economy/tests/market.spec.ts` |
| 用户额度先批准后扣款，人不能自行提额 | `patron.ts`、`economy_approvals` | `plugins/economy/tests/governance.spec.ts` |
| 模型 token 与 VC 分开，未报告不被当成零 | `policy.ts`、`patron.ts`、`economy_usage` | `plugins/economy/tests/governance.spec.ts` |
| 模型用量按会话归属：累计样本变成增量，未绑定会话不归属，重放倒退以当前样本为新基线 | `session-usage.ts`、`session-bridge.ts`、`economy_session_bindings` | `plugins/economy/tests/session-usage.spec.ts` |
| 协商本身不动钱，接受并应用才产生新版本 | `social.ts` | `plugins/economy/tests/governance.spec.ts` |
| 相同环境归入同一观察键；验收是晋升门槛；薄样本不确定 | `economy-domain/evolution.ts`、`evolution.ts` | `packages/economy-domain/tests/evolution.spec.ts`、`plugins/economy/tests/evolution.spec.ts` |
| 先复用后生成：基线、通过数与成本排序，绝不按声望或热度 | `evolution.ts`、`economy-domain/evolution.ts` | `plugins/economy/tests/evolution.spec.ts` |
| 晋升只追加决策行，旧默认保留为 `retained`，只影响新会话 | `evolution.ts`、`economy_baselines` | `plugins/economy/tests/evolution.spec.ts` |
| 连接器默认只读，写/凭据/安装/付费转人工批准，越界直接拒绝 | `connector.ts`、`economy-domain/evolution.ts` | `plugins/economy/tests/evolution.spec.ts` |
| 外界不可用不阻塞本地资产与任务 | `connector.ts` 的局部失败语义 | `plugins/economy/tests/evolution.spec.ts` |

## 5. Acceptance Evidence

后端准则由 `plugins/economy/tests/acceptance.spec.ts` 的可执行探针覆盖，更深的场景在它点名的模块用例里；HTTP 面由 `plugins/economy/tests/http.spec.ts` 覆盖；页面与界面准则由 `plugins/economy-app` 与 `plugins/economy-ui` 的用例覆盖。

| 准则 | 探针 | 覆盖内容 |
| --- | --- | --- |
| AC-01 | `acceptance.spec.ts` AC-01 | 余额不足与非法金额不留任务、不留流水、无负数 |
| AC-02 | AC-02 | 资助与公开之间崩溃后解冻，重放不二次冻结 |
| AC-03 | AC-03 | 并发验收只支付一次、只写一条结算 |
| AC-04 | AC-04 | 取消退款；争议期资金冻结且不能单方取消 |
| AC-05 | AC-05 | 购买只扣一次并授权固定版本 |
| AC-06 | AC-06 | 次数型授权按执行幂等消耗；缺道具拒绝装配 |
| AC-07 | AC-07 | 被拒生产只花审核费并保留证据 |
| AC-08 | `economy-app/tests/pages.spec.ts`、`economy-ui/tests/panel.spec.tsx`、`plugins/economy/tests/usability.spec.ts` | 任务页呈现奖励、验收与状态；UT-1/UT-2 的结构面（发布 2 步、接取+交付+裁决 3 步、奖励恰好一次） |
| AC-09 | `economy-app` 市场与资产页、`economy-ui` 市场页签、`usability.spec.ts` | 报价含价格、费用、总价与到期；UT-3 结构面（报价→购买→库存 3 步） |
| AC-10 | `economy-app` 生产页、`economy-ui` 生产页签、`usability.spec.ts` | 审核费与不可退后果、证据字段、被拒保留草稿；UT-4 结构面（创建→付费→测试→审核→上架 5 步） |
| AC-11 | `economy-app` 钱包页、`economy-ui` 钱包页签、`usability.spec.ts` | VC 与 token 额度并列且独立；超额拒绝；未报告显示「未报告」；UT-5 结构面（设额度→拨款→超限挂起→批准→发布 5 步） |
| AC-12 | `economy-ui/tests/panel.spec.tsx`、`styles.spec.ts` | 四态（`progressbar`/`alert`+重试/空态/正常）、标签页键盘（方向键、Home/End）、双语词典键对等、`prefers-reduced-motion` 降级、令牌化颜色 |
| AC-13 | `economy-app` 论坛页与协商工具、`plugins/economy/tests/governance.spec.ts` | 讨论不改账；接受并应用才产生新版本 |
| AC-14 | `economy-ui/tests/source.spec.ts`、`plugins/economy/tests/http.spec.ts` | 私读他人钱包返回 `ECON_FORBIDDEN`；切换主体丢弃在途响应并清空筛选与草稿 |
| AC-17 | AC-17 | 先复用后生成；晋升保留旧默认；证据不足不晋升 |
| AC-18 | AC-18 | 无订单自主候选存在，谱系记录父版本，不伪造成交 |
| AC-19 | AC-19 | 小样本为不确定；新环境不继承旧结论；候选可共存 |
| AC-20 | AC-20 | 越界外发被拒并留审计行；外界不可用不阻塞本地 |
| AC-15 | AC-15 | token 四桶、未报告标记、与 VC 无关 |
| AC-16 | AC-16 | 参数可版本化发布，且不改任何余额 |

AC-08 至 AC-11 的验收文字含 UT-1 至 UT-5 的可用性阈值。结构面（信息齐全、四态、键盘、双语、减少动态、动作数）已有自动化证据：`usability.spec.ts` 证明每个核心任务的动作数与决定事实可见；阈值本身（完成率、错误数、SEQ）需要 5 名目标用户试运行，不能由组件用例代替，因此这几条仍标记为「结构通过、阈值待实测」。

## 6. Current Status

六个包共 240 条用例通过：领域 40、表 8、宿主服务 99（含 14 条验收账本探针、6 条 HTTP 面探针、3 条连接选择探针、2 条短周期与 1 条长周期、1 条 60 轮稳态仿真、1 条参数校准矩阵、5 条核心任务结构探针、7 条会话用量归属探针、3 条试跑包探针、4 条试跑汇总探针）、经济应用 64（页面 20、工具 38、注册与回滚 6）、客户端面板 23、组合包 6。AC-01 至 AC-07、AC-12 至 AC-21 的结构面已通过；AC-08 至 AC-11 的结构面通过、可用性阈值待真人试运行。2026-11-06 已在稳定测试节点 `deepseek\.dsh` 的 web profile 完成组合包安装、真实宿主启动、浏览器内面板验证与真机会话闭环：经济服务激活、`/economy/api/*` 按身份回答、参数版本写入真实 SQLite、`@veren/economy-ui` 浏览器包由宿主广告并取回 200；面板在 Edge 中真实渲染，四态、页签与主体切换可用；从面板「以当前主体打开任务页」经 `appHost/open` 打开带 `personId/controllerId` 的任务列表页会话，页面打开即绑定会话，真实回合为 `person_bridge` 写入三条按轮增量（`13875/86`、`124/377/13824`、`492/608/13824`，全部 `reported=1`），绑定行同步推进。期间修复并安装 `@veren/app-host-ui` 两处 `appHost/open` 参数个数缺陷（2.2.2），使应用页面会话在真机可打开。同日完成短周期参数校准与 20 轮长周期仿真：货币守恒、无负数、每任务一条结算，外部有效率与 token 透明度 100%，基尼 0.20（见[校验记录](./review/)）。尚未完成：5 名目标用户的可用性实测、更长周期的稳态校准。费用、限额、样本阈值与探索预算仍是校准值，不是已验证的经济常数。真人试跑的准备包已完成：`plugins/economy/scripts/seed-trial.mjs` 一条命令在稳定节点播种四个主体、预算、任务、目录条目与草稿单，写出 `usability-trial-pack.json`；重复运行会核对后复用同一包；`tests/usability-trial.spec.ts` 断言每个核心任务起点可达、UT-2 可走完到 `paid`、已用过的包判定为不可用；真机演练确认面板入口打开的页面会话显示播种任务与额度。记录表汇总也已脚本化：`plugins/economy/scripts/trial-report-cli.mjs` 从 CSV 复算完成率、平均错误与 SEQ 并给出 pass/fail/partial（退出码 0/2/3），`tests/trial-report.spec.ts` 守住三项阈值与「不足五人不算通过」。真机键盘路径复核通过：焦点从主体输入框经 Tab 到「应用」按钮、Enter 提交，`trial_alice` 的 200 VC 与 200000 token 上限可见；切到 `trial_bob` 后上一主体数字消失，页面无报错。主持脚本、任务卡、记录表与判定口径见[真人试运行包](./usability-trial/)。面板身份体验已补：宿主新增只读身份目录 `GET /economy/api/identities`（只含人 id 与控制主体 id，不含余额），面板主体区提供「已知主体」下拉，创始者/运营者可以直接选中任一身份查看其账本；缺身份时返回 `ECON_IDENTITY_REQUIRED` 并引导补全，而不是显示「你无法读取这个范围」。真机复核：下拉列出全部已开户身份，只填一个字段提交时给出补全提示且无 alert，选中 `trial_alice` 后正确显示 200 VC 与 200000 token 上限。创始人上帝视角另已落地：`GET /economy/api/operator` 一次返回全部账户与余额、任务状态计数、结算、市场规模、按人模型用量、发行与回收总量和审计次数；它只读、无写控件、每次读取向 `economy_operator_reads` 追加审计行，由 `operatorView` 配置开关（默认开启）。真机复核：面板「全生态」页签显示发行总量 2000、回收 10、9 个账户余额（含 `trial_alice 240 + 60` 冻结）、任务计数与用量；审计计数 1。页签死角也已消除：没有执行主体时不再发请求（此前会由客户端抛出 `ECON_FORBIDDEN` 并显示成「无法读取这个范围」），面板默认落在「全生态」，其余页签显示「先选择你以谁的身份操作」；任何真实错误的提示里都有「打开全生态视图」按钮作为退路。两种状态（无身份、目录选中 `trial_alice`）逐页签真机复测：14 张截图在 `artifacts/economy-tabs/`，无 `ECON_FORBIDDEN`、无 alert。

## 7. 新基线 M1（2026-11-07）

按 [游戏经济最终方案](./game-economy/) 与 [运行内核重构](./runtime-redesign/) 落地第一块：新增
`@veren/game-kernel`（`plugins/game-kernel`）——持久 Goal/Run 三表（`game_goals`、`game_runs`、
`game_run_events`）、租约调度、重启恢复、只追加状态事件、注入式 Worker/Verifier；不调用模型、不移动资金、
不自动安装插件。8 条用例在真实 SQLite + Cordis 组合上通过：单次激活单运行、租约互斥、过期租约重启后重领
（attempt=2）、worker 失败转 `retryable`、单次完成幂等、非法转移拒绝、目标停止后拒绝领取。

下一步：真实 `HostWorker`（宿主 `standard` preset）+ 观察者 + 确定性验收 + 稳定节点 RT-00/01/02 证据；
旧 Evolution/Niche/Candidate/Trial/Baseline 退出运行方案，只保留历史文档。

真机进度（2026-11-07）：`@veren/game-runner` 已落地并装入稳定节点 `deepseek\.dsh` 的 web profile
（组合包 `@veren/game-bundle`）。`POST /game/api/goals` 真实创建目标、激活运行、经宿主 `sessionController`
创建带 `standard` preset 的受限会话并投递工作消息：run `run_df159fbf…` attempt 1 首次因服务 inject 缺
`sessions` 失败并转 `retryable`，修复后 attempt 2 创建真实会话 `session-7b13d780…`（工作区
`artifacts/game-work/rt-01`，已绑定 agent-person）；宿主重启后该运行仍在库中，runner 在启动时检测到会话消失、
把运行转回 `retryable` 并再次投递 attempt 3（新会话 `session-ac1d16c8…`），目标与运行均未重复。

观察者与重试清理也已落地（2026-11-07）：runner 以 `session/event` 全局观察 `turn/end`，按会话 id 找回
所属运行并自动进入 `observing → verifying → 确定性文件验收`；attempt 达到上限的 `retryable` 运行在
下一次投递前被显式判 `failed`，不再停在可领取状态。真机 `run_9b567393…`（目标 `goal_a8e4169e…`，
工作区 `artifacts/game-work/rt-02`）走完真实会话：会话 turn 结束后观察者自动验收，因 `summary.md`
不存在而把运行判为 `failed`（`verification failed`），没有把模型自述当成通过——这是 RT-04 方向的第一条
真机证据。同一会话投影显示 `tokenUsage` 全为 0、`llmMs=0`，说明该次 `opencode-go/deepseek-v4.1-flash`
模型调用没有真正发生，RT-01 的“真实交付 + 通过验收”仍被此环境问题阻塞，下一轮先定位模型提供方可用性。

尚未完成：真实会话产出文件后的成功验收（RT-01 全闭环）、模型提供方可用性、以及游戏层
（角色属性/技能/装备/配方）。

RT-00/01/02/04 真机闭环（2026-11-07）：模型提供方问题已定位——该 dev home 的默认路由
`opencode-go/deepseek-v4.1-flash` 未真正发起调用（token 全 0、`llmMs=0`）；runner 增加 `provider`/
`model` 覆盖并通过组合包配置为 `deepseek-official/deepseek-flash` 后，真实会话正常产生用量。
`run_f893ff65…`（目标 `goal_96bc6a66…`）与 `run_3b939f5a…`（目标 `goal_fcf631c7…`）均完成全闭环：

- `POST /game/api/goals` 创建目标、激活运行、创建真实受限会话并投递工作消息；
- 会话使用宿主 `standard` preset，绑定真实 `agent-person`（`personId=agent_b2913013…`，
  `professionId=standard`，`source=policy`）；
- 真实模型用量入库：一次运行 `uncachedInputTokens=9351`、`outputTokens=376`、
  `cacheReadTokens=109952`；另一次 `30094/301/88832`；
- 模型实际写出 `summary.md`，内容与 `notes.md` 一致（alpha/beta、gamma/delta）；
- 会话 `turn/end` 触发观察者，自动进入 `verifying` 并做确定性文件验收，运行 `completed`，
  证据 `file present: summary.md (75 bytes)`；目标随运行完成自动置 `completed`；
- 宿主重启后 completed 运行仍在库中，`POST /game/api/tick` 返回 `idle`，没有重复目标、重复投递或
  重复验收；
- 反例同样成立：`run_9b567393…` 的会话没有产出文件，观察者把运行判 `failed`（`verification failed`），
  没有把模型自述当通过。

当前 RT 状态：RT-00 通过（真实身份、基础能力、真实交付）；RT-01 通过（无页面操作自动交付并验收）；
RT-02 通过（complete 幂等 + 重启后无重复；执行中重启的会话恢复见前文 attempt 重投证据）；
RT-04 通过（自述不敌证据）。RT-03（空闲不调用模型）有 `tick=idle` 证据，RT-05~RT-08 待做。
下一阶段进入游戏层 M2（角色属性、精力/熟练度、技能、装备、配方）与 M3 经济接入。

## 8. 游戏层 M2 第一批（2026-11-07）

新增两个包，把 `game-economy.md` 的角色与规则落成可执行代码：

- `@veren/game-domain`（`packages/game-domain`）：纯规则。属性上下界与截断、精力消耗/休息恢复、收益递减的
  熟练度、技能前置与学习、信用事实与档位、装备四槽位/耐久/效率/维护、配方输入输出（失败只消耗列出的材料）、
  工作资格（精力/信用下限）与固定报酬结果。13 条用例，全部是确定性输入输出。
- `@veren/game-character`（`plugins/game-character`）：持久角色。四张表 `game_characters`/
  `game_proficiency`/`game_skills`/`game_equipment`；`CharacterBook` 是唯一写者（create/read/rest/
  applyWork/equipItem/maintainItem），`ctx.gameCharacter` 服务在共享源带表时复用、否则打开
  `game-character.sqlite`。5 条用例覆盖创建、休息封顶、成功/失败工作、装备槽位与维护。
- `@veren/game-bundle` 增加 `game-character` 行；插件已装入稳定节点 web profile，宿主重启后
  `/game/api/runs` 仍 200、已完成运行状态不变。

M2 余下：角色服务 HTTP 面、精力/熟练度接入真实运行（完成一次 Run 扣精力、涨熟练度、记信用）、
装备与技能资产和真实已安装插件绑定、配方制作入口、游戏初始内容（职业/委托/商店/设施）。当前累计
271 条用例（原 240 + kernel 9 + runner 4 + domain 13 + character 5，另有 bundle 无运行时用例）。
- 角色 HTTP 面已挂载：`/game/character/api`（create/read/rest/work/equip/maintain）。
- 真实运行接入角色（2026-11-07 真机）：创建角色 `rt_char`（engineer，起始 80/500/100/60）后，用
  `createdBy=rt_char` 创建目标 `goal_0eaf9676…` 并走真实 Agent（运行 `run_908875e0…`）：模型写出
  `summary.md`（75 字节），观察者自动验收通过，运行 `completed`；随后角色变为
  `energy=60, credit=108, mood=63, proficiency.engineer=4`，与规则一致（精力 −20、验收信用 +8、
  心情 +3、熟练度 +4）。宿主重启后角色数值不变、`tick=idle`，说明角色库与运行恢复都持久。
- 角色库存/技能/制作已落地（2026-11-07 真机）：`game_inventory` 表与 `grantItems`、`learn`、`craftRecipe`
  方法；HTTP 增加 `/inventory`、`/skills`、`/craft`。真机 `rt_crafter`（engineer）：发放 wood=4 →
  学 `s1`（消耗 1，wood=3）→ 制作配方（消耗 wood=2、精力 10，产出 plank=3）→ 读取
  `energy=70, wood=1, plank=3, skills=[s1:1]`；失败制作只消耗配方列出的材料（用例覆盖）。
- 角色包用例增至 7 条（创建/休息/成功与失败工作/装备/维护/学技能/制作），累计 273 条。
- 装备安装校验与初始内容已落地（2026-11-07 真机）：`LocalInstallRegistry` 把 `installRef` 解析到
  profile `node_modules` 并要求存在 `package.json`；真机 `rt_equip` 装备
  `installRef=@veren/game-character` 成功（200，装备持久化），装备
  `plugin:not-installed-anywhere` 被拒（400 `not-installed`）。`/game/character/api/catalog` 返回初始
  目录（3 职业、2 技能、2 配方、3 商店条目）。角色包用例增至 9 条，累计 275 条。
- 委托与会话闭环（2026-11-07 真机）：新增 `game_quests` 表与 `seedQuests`/`listQuests`/`takeQuest`/
  `completeQuest`；初始目录含 3 个委托。HTTP 增加 `GET /quests`、`POST /quests/seed`、
  `POST /quests/:id/take`、`POST /quests/:id/complete`。真机：`rt_quest`（researcher）接取
  `quest-first-summary` → `taken`，完成成功 → 委托 `completed`、报酬 20、角色
  `energy=70/credit=108/mood=63/proficiency.researcher=2`；重复完成被拒（400）。
- 角色包用例增至 12 条，累计 278 条。报酬目前只记录在委托结果里，尚未入 VC 账本（M3）。
- VC 钱包与委托入账（2026-11-07 真机）：新增 `game_wallet_accounts`/`game_wallet_transactions`/
  `game_wallet_entries`，复用 `@veren/economy-domain` 的金额校验与借贷平衡检查；`GameWallet` 提供
  `issue`/`pay`/`recycle`/`history`，每笔交易唯一 `business_key`，发行/支付重试不会付两次；发行账户作为
  铸造侧可为负（已发行总量），其它账户余额非负。委托完成成功时从金库（`system:treasury`，首次幂等注资
  10000）向角色支付 `reward_vc`。HTTP 增加 `GET /characters/:id/wallet`。真机：`rt_wallet`（engineer）
  接取并完成 `quest-plank-order` → 钱包 `available=30`，角色 `energy=65/credit=108/mood=63/
  proficiency.engineer=4`；重复完成被拒（400），余额不变。
- 角色包用例增至 13 条，累计 279 条。
- 商店购买与幂等扣款（2026-11-07 真机）：`CharacterBook.buy` 用钱包 `payOnce` 扣款并发放材料，请求 id
  相同只生效一次；不足余额拒绝。HTTP `POST /characters/:id/buy`。真机 `rt_wallet`：购买 wood×2
  （3 VC/件）→ 钱包 30→24、库存 wood=2；同一 `requestId` 重放 → `applied=false`、余额与库存不变；
  超额购买 → 400 `insufficient funds`。角色包用例增至 14 条，累计 280 条。
- 委托↔真实运行自动打通（2026-11-07 真机）：Goal 增加 `metadata`（持久化 `metadata_json`），runner 验收后
  若 `metadata.questId` 存在则调用角色簿 `completeQuest`（一次性完成工作、涨熟练度、付委托报酬），否则回退到
  普通工作结算；HTTP 创建目标接受 `metadata`。真机：`rt_auto`（researcher）接取 `quest-auto-summary` →
  带 `metadata={questId}` 创建目标 `goal_673dc3b1…` → 运行 `run_ebadda79…` 真实执行并自动验收完成 →
  委托 `completed`（owner=rt_auto）、钱包 20、角色 `energy=70/credit=108/mood=63/proficiency=2`
  （精力只扣一次，没有重复结算）。新增第 4 个初始委托 `quest-auto-summary`，`seedQuests` 改为按 id 补齐缺失项。
- 学习/制作/维护的 VC 成本接入（2026-11-07 真机）：`SkillGate` 增加可选 `vc`；`CharacterBook.learn` 扣
  学习费、`craftRecipe` 扣配方 `inputs.vc`、`maintainItem` 扣维护费，全部支付到回收账户
  `system:recycle` 且按 `requestId` 幂等；HTTP 三个端点接受可选 `requestId`。真机 `rt_wallet`：学习
  `s1`（5 VC）与制作（5 VC）后钱包 24→14、`system:recycle=10`，产出 `plank=3`、`wood=0`。
  角色包用例增至 16 条，累计 282 条。
- 装备购买/真实安装校验/耐久（2026-11-07 真机）：装备行区分"已拥有(equipped=0)"与"已装备(equipped=1)"，
  `read` 只把已装备项放进 `CharacterState.equipment`，新增 `ownedEquipment`；`buyEquipment` 从商店扣款
  （金库）并校验 `installRef` 指向真实已安装包；工作完成后每件已装备物品耐久 −5。真机 `rt_wallet`：
  购买 basic-hammer（10 VC）→ 钱包 14→4、获得未装备物品（耐久 100）；装备 → 200 且出现在
  `equipment`；同一物品用 `plugin:fake-tool` 购买 → 400 `not-installed`。角色包用例增至 17 条，
  累计 283 条。
- 工作室与托管合同（2026-11-07 真机）：新增 `game_studios`/`game_studio_members`/`game_contracts`；
  `StudioBook` 支持创建工作室（所有者即成员）、加成员（仅所有者）、公共钱包出资（幂等）、创建合同
  （组织者/执行者/验收者必须不同、分成基点和 ≤10000）、注资进 `contract:<id>` 托管、执行者接取、验收者
  结算；成功按约定基点支付、余额退组织者，失败全额退款；非当事人操作被拒。HTTP 增加
  `/studios`、`/studios/:id/members|contribute|contracts`、`/contracts/:id|fund|accept|settle`。
  真机：`rt_auto` 工作室、合同 20 VC（worker 50%/reviewer 20%），注资→接取→结算后
  `rt_quest=10`、`rt_wallet=8`（原 4 + 4）、`rt_auto=6`（20−20+6），托管清零。
  角色包用例增至 19 条，累计 285 条。
- RT-05 停止条件与 RT-06 认证（2026-11-07 真机）：`GameKernel.fail` 在目标失败次数达到
  `stopConditions.maxConsecutiveFailures` 后把目标置 `failed`，之后 `activateGoal` 被拒（用例覆盖）。
  runner 与 character 的 HTTP 写面默认拒绝匿名：配置 `apiToken`（空则拒绝一切写），
  `allowAnonymous` 仅在显式开发模式下允许并打警告；写请求需 `x-game-token` 头。真机（稳定节点）：
  `POST /game/api/tick` 与 `POST /game/character/api/characters` 无令牌均 401 `GAME_AUTH_REQUIRED`，
  带令牌 200；`GET /game/api/runs/:id` 仍 200。kernel 用例增至 10 条，累计 286 条。
- 合同↔真实运行打通（2026-11-07 真机）：Goal `metadata` 支持 `contractId` + `reviewer`；runner 验收后先由
  指定验收者 `settleContract`（托管按约定分成支付），再把工作结果应用到执行者角色；并加"同一运行正在验收"
  的并发保护，避免重复应用。真机：`rt_c2`（engineer）接合同（20→10 VC，worker 50%/reviewer 20%），
  真实 Agent 写出 `summary.md`、运行 completed、合同自动 `settled`；结算后 `rt_c2=5`、`rt_auto=10`、
  `rt_wallet=6`，执行者角色 `energy=60/credit=108/mood=63/proficiency=4`（精力只扣一次，分成只付一次）。
- 玩家市场（2026-11-07 真机）：新增 `game_listings` 与 `GameMarket`：卖家把库存材料挂单（货物移出库存）、
  买家经钱包付款后收货（`requestId` 幂等）、卖家可取消并退回货物、已售挂单不会二次成交；非卖家不可取消、
  自买自卖被拒。HTTP `GET/POST /market/listings`、`POST /market/listings/:id/buy|cancel`。
  真机：`rt_c2` 以 3 VC 买入 wood 后挂单 4 VC，`rt_auto` 购买成功：`rt_c2` 钱包 2→6、`rt_auto` 6、
  买家库存 wood=1，挂单状态 `sold`。角色包用例增至 20 条，累计 287 条。
- 能力资产与版本使用（2026-11-07 真机）：新增 `game_assets`/`game_asset_revisions`/`game_asset_usages`
  与 `AssetBook`（发布 v1、修订递增版本、按运行记录使用的版本、列出使用记录）；HTTP `/assets`、
  `/assets/:id/revise`、`/assets/:id/usages`；runner 在投递运行后按 Goal `metadata.assetId` 记录本次使用的
  资产版本。真机：发布 skill v1 → 运行 `run_7b6c4668…` 使用 v1 → 修订到 v2 → 运行 `run_8cab5b58…`
  使用 v2；使用记录保留 `{v1, v2}`，旧运行仍可复现（RT-07/RT-08 方向证据）。角色包用例增至 21 条，
  累计 288 条。

## 9. 最终验收自查（2026-11-07）

对照 [游戏经济最终方案](./game-economy/) §17、[社会世界模型](./world-model/) §14、[运行内核审查](./runtime-redesign/) §11。

| 验收面 | 状态 | 证据 / 缺口 |
| --- | --- | --- |
| 角色出生 | ✅ | 真实 agent-person 绑定、`standard` preset 基础工具、每目标工作区；有真机会话证据 |
| 劳动（真实 Agent） | ✅ | Goal/Run + HostWorker + Observer + Verifier，无自报成功；两轮真机交付 |
| 成长 | ✅ | 精力/熟练度/信用/心情/技能/装备/设施槽位，4 职业；专注=token 预算已真机强制（超预算运行 failed 且不结算） |
| 制作 | ✅ | 配方输入输出确定、失败只耗列材料、VC 成本入回收、用例覆盖；6 配方 |
| 委托 | ✅ | 8 个初始委托（入门+进阶信用下限），真实执行/验收/入账；daily-tidy 真机闭环 |
| 市场 | ✅ | 系统商店（材料/装备）+ 玩家材料市场；技能包/插件授权/服务未上架（不在"基础商品"硬要求内） |
| 工作室 | ✅ | 成员、公共钱包、共享库存、公共决议（仅所有者批准并执行）、三方合同托管结算均已真机验证 |
| 稳定 | ✅ | 空闲 `tick=idle`、尝试上限/失败停止、重启恢复、完成幂等、单次结算 |
| 边界 | ✅ | 无自主进化/自动改规则/自动装插件；写面默认拒绝匿名 |
| 记忆 | ✅ | 会话与笔记持久化；`game_works` 按身份记录交付作品（目标/工作区/证据），可列出并在后续复用 |
| 分工 | ✅ | 组织者/执行者/验收者三方，利益冲突与权限拒绝 |
| 交换 | ✅ | 委托、市场、合同、商店四条支付路径均走钱包且幂等 |
| 资产 | ✅ | 真实安装校验、耐久、版本修订、按运行记录版本；能力资产可由发布者授权共享进工作室，含 `studioId` 的运行只在已共享时记录使用；退役按用户要求不做 |
| 组织 | ✅ | 工作室/公共钱包/公共决议/合同/库存容量（设施增加 10 格）已通 |
| 自主 | ✅ | `game_projects` + Runner `metadata.projectId`，无雇主/无报酬真机闭环 |
| 安全 | ✅ | 操作令牌或宿主浏览器会话（rowserSessionAuth，校验 dsh-auth-* 签名 Cookie）、受限工作区、无自动扩权 |
| RT-00/01/02/03/04 | ✅ | 真机证据见前文 |
| RT-05 | ✅ | 失败预算耗尽即停止并拒绝重新激活（用例） |
| RT-06 | ✅ | 匿名写 401、带令牌 200（真机） |
| RT-07/08 | ✅ | 资产修订与按运行版本记录真机验证；`game_run_metrics` 已采集真实 token/时长并可按标题比较 |

结论：三份验收表的全部行项均已通过（按本表口径）；剩余只有**生产认证适配器接入**（宿主级部署工作）与"内容是否充足"的主观确认。
- 工作室共享库存与公共决议（2026-11-07 真机）：新增 `game_studio_assets`（共享材料）与
  `game_studio_decisions`（标题/提议者/金额/收款人/状态/批准人）；`StudioBook` 增加
  `contributeStock`（成员把个人库存转入共享，拒绝不足）、`studioStock`、`proposeDecision`（任何成员）、
  `approveDecision`（仅所有者，执行时从工作室钱包支付且幂等）、`rejectDecision`、`listDecisions`。
  HTTP `POST/GET /studios/:id/stock`、`POST/GET /studios/:id/decisions`、
  `POST /studios/:id/decisions/:decisionId/approve|reject`。真机：`rt_auto` 贡献 wood 1 与 2 VC；
  `rt_quest` 批准被拒（400 `does not hold owner`），所有者批准后决议 `executed`，`rt_quest` 钱包 3→5，
  工作室钱包归零。角色包用例增至 23 条，累计 290 条。
- 自主项目（2026-11-07 真机）：新增 `game_projects`（拥有者/标题/类型 tidy|study|create/工作区/验收/状态）与
  `createProject`、`projectsOf`、`completeProject`（幂等；重复失败/完成后拒绝改状态）；HTTP
  `POST /projects`、`GET /characters/:id/projects`。Runner 支持 Goal `metadata.projectId`：验收后先应用工作
  结果（精力/熟练度/信用/心情），再把项目置 completed/failed。真机：`rt_c2` 创建 "tidy notes" 项目并创建
  带 `projectId` 的目标，真实 Agent 写出 `summary.md`、运行 completed、项目自动 `completed`；角色
  精力下降且熟练度增长（无雇主、无 VC 报酬）。角色包用例增至 24 条，累计 291 条。
- 运行指标 RT-07/08（2026-11-07 真机）：新增 `game_run_metrics` 与 `RunMetricBook`：每次验收后记录
  run/goal/成功、时长、宿主 `tokenUsage` 投影四桶合计、证据数；同一 run 只记一次；按目标标题汇总
  runs/成功率/平均时长/平均 token。Runner 经 `ctx.sessionProjections` 读取真实用量（缺失保持未知为 0）。
  HTTP `GET /metrics/runs`、`GET /metrics/summary`。真机：`run_5255008b…` 完成后指标为
  `success=true, durationMs=15190, tokens=179506, evidence=1`，汇总同值。角色包用例增至 25 条，
  累计 292 条；RT-07/08 的"成本/质量对比"数据面已具备。
- 内容扩展（2026-11-07 真机）：初始目录扩到 4 职业（新增 operator）、6 技能（testing/editing/woodworking/
  operations 等带 VC 成本）、6 配方、6 商店条目（新增 iron/设施）、8 委托（新增 daily-tidy/artisan-order/
  repair-order/trusted-ops，含进阶信用下限）。真机：`rt_ops`（operator）接取并完成 `quest-daily-tidy`，
  运行 completed、委托 completed、钱包 15；指标新增 `run_c77f31af…`（9172 ms / 119789 tokens），
  说明同型任务成本/质量可直接比较。委托种子按 id 补齐后为 8 条。
- Player UI（2026-11-07 真机）：`GET /game/character/api/ui` 直接提供一张无构建工具链的静态页面（原生 JS +
  CSS，明暗主题自适应），含角色/委托/商店/市场/工作室/指标六个页签；写操作携带 `x-game-token`（输入框、
  localStorage 记忆），错误显示服务端文案。委托页可直接"接取并启动真实运行"（自动带上委托验收项与
  `metadata.questId`）。浏览器真机（Edge headless）逐页签截图：`artifacts/game-ui/*.png`；8 条委托、
  市场挂单、指标汇总、工作室空态均正确渲染，`statusError=false`，无未捕获 JS 异常。角色包用例增至 26 条，
  累计 293 条。
- 完整回归（2026-11-07 稳定节点重启后）：入口页面 200；`/game/api/runs/x`、角色、委托、目录、市场、
  指标汇总、工作室库存、角色项目、资产、UI 全部 200；`POST /game/api/tick` 无令牌 401、带令牌
  `{"kind":"idle"}`；`rt_c2` 钱包 6 与之前结算一致，认证、空转、持久化均无回归。
- 专注预算、设施容量与作品记忆（2026-11-07 真机）：Goal `budgetTokens` 经 HTTP 传入并在验收前用宿主真实
  token 用量强制：超预算时 `kernel.fail`（明确 lastError），不做角色结算；设施（equipped facility）给库存
  容量 +10（基础 20），`buy`/`grantItems`/`craft` 超容拒绝；新增 `game_works` 按身份记录交付作品
  （goal/工作区/证据，按 goal 幂等）与 `GET /characters/:id/works`，runner 验收通过后写入。
  真机：`rt_auto` 预算 1000 的运行 `run_0f56796d…` 以 `token budget exhausted: used 120595 > 1000`
  失败，角色精力保持 50；`rt_ops` 成功运行后 works 出现 `summary.md` 证据；容量端点返回 20。
  角色包用例增至 28 条，累计 295 条。
- 工作室共享能力资产（2026-11-07 真机）：新增 `game_studio_capabilities` 与 `AssetBook.share/unshare/sharedIn/isShared`：
  发布者（必须是工作室成员）可把自己的能力资产共享进工作室，仅工作室所有者可移除；`GET/POST /studios/:id/assets`、
  `POST /studios/:id/assets/:assetId/remove`。Runner 在 Goal 带 `studioId` 时校验资产确已共享，未共享则不记录使用。
  真机：`rt_auto` 发布 tool 并共享进 RT Studio，带 `{assetId, studioId}` 的运行 completed 且使用记录为 v1；
  所有者移除后共享列表为空。角色包用例增至 29 条，累计 296 条；验收表"资产"行转为 ✅。
- 最终全量回归（2026-11-07）：13 个游戏接口全部 200（运行/角色/作品/项目/委托/目录/市场/指标/资产/工作室库存/
  共享资产/决议/UI）；无令牌写 401；空闲 `{"kind":"idle"}`；`rt_c2=6`、`rt_auto=1`、`rt_ops=15`、
  `rt_wallet=6`、`rt_quest=5` 与各轮结算一致；5 条真实运行指标（含预算失败 1 条）跨重启保留。
  游戏用例 56 条（domain 13 + kernel 10 + runner 4 + character 29），累计 296 条；`check:plugins` 93 个
  插件清单合规、`check:entries` 149 入口可加载；验收表全部行项 ✅。
- Player UI 嵌入 DSH 外壳（2026-11-07 真机）：新增 `plugins/game-ui` 客户端插件（`dsh.client`，React + 原生 CSS，
  i18n 双语，主面板 + 侧栏 "游戏" 入口，order 25），读 `/game/character/api` 与 `/game/api`，委托页可
  "接取并运行" 真实目标、市场页可购买、指标页展示真实成本；写操作携带 `x-game-token`（localStorage
  `game.token`）。`@veren/game-bundle` 增加第 4 行 `game-ui` 与依赖，profile 以 link 方式装入。
  浏览器真机（Edge headless，1440×900）：侧栏出现 "游戏"（与 "经济" 并列），打开后面板显示 8 条委托；
  市场页 1 行、指标页 5 行；`pageerror`/console error 均为 0；截图 `artifacts/game-ui/panel-quests.png`、
  `panel-market.png`、`panel-metrics.png`、`shell.png`。game-ui 用例 1 条（双语词典键一致），累计 297 条。
- 生产认证适配器（2026-11-07 真机）：新增 `packages/game-auth`（纯校验，Node crypto）：按宿主
  `client-connection/browser-session` 签名密钥校验 `dsh-auth-<sha256(authority)>` Cookie（v1 浏览器会话、
  v2 API operator，检查签名、受众、有效期），拒绝伪造/过期/错受众/错密钥。character 与 runner 的
  Config 增加 `browserSessionAuth`（默认 false，显式开启）；服务注入 `credentials` 读取一次密钥并在
  `credentials/record-updated` 时刷新；`authorize` 同时接受操作令牌与宿主浏览器 Cookie。
  组合包在稳定节点开启该选项。真机（Edge headless，已登录外壳）：同源无 `x-game-token` 的
  `POST /game/api/tick` 与 `POST /game/character/api/characters` 均 **200**；curl 无 Cookie/令牌 **401**；
  伪造 Cookie **401**；操作令牌仍 **200**。game-auth 用例 5 条，累计 302 条。
- 模拟试玩与界面修正（2026-11-07）：以新玩家路径真机试玩（`artifacts/game-playtest/*.png`）：
  控制台创建 `play_res`（researcher）→ 接取唯一开放的 `quest-artisan-order` → 真实运行 31.3s / 252022 tokens
  后 completed → 钱包 +25（余额 25）、精力 80→68、artisan 熟练度 +4；随后购买 wood×2（余额 19）并以 5 VC
  挂单（`open`）；嵌入面板可读委托 8 行、市场 2 行、指标 6 行。试玩暴露并已修复：委托表增加"信用"列、
  长 id 缩短（保留完整 id 于 title）、市场增加"取消"按钮、嵌入面板新增"工作室"页签（共享库存与决议）。
  复测：委托 9 行（含信用列）、市场出现"购买/取消"、工作室页签显示 `{"wood":1}` 与 `pay helper` 决议。
  仍存 UX 缺口：面板缺角色/商店/创建入口、接取依赖浏览器 prompt、市场无"我的挂单"筛选、指标无按角色过滤。
- 试玩问题修复（2026-11-07）：针对上一轮试玩发现的六类问题落地修复：
  （1）委托改为**每角色独立状态**（新表 `game_quest_states`，take/complete 按 person 记录，奖励按
  `quest:<person>:<quest>:reward` 幂等）；`GET /quests?personId=` 返回个人状态，其他人不再被全局完成挡住。
  （2）接取校验职业，不匹配返回 `profession-mismatch`。
  （3）控制台与面板去掉浏览器 prompt：委托页内联"工作区"输入，先用 `POST /workspaces/check` 校验目录
  存在且可写，再接取并派发真实运行；头部用"当前角色"（localStorage `game.actor`）统一身份。
  （4）面板新增"角色"页签（列表/选择/创建，头部 datalist 补全）与"商店"页签（按当前角色买材料）。
  （5）市场增加卖家筛选、仅本人挂单显示"取消"；指标按 `owner` 过滤（`game_run_metrics.owner`）。
  （6）新玩家引导：角色页签空态提示、创建表单职业下拉、控制台状态消息不再被刷新覆盖。
  真机：`play7_res` 在面板内选中角色、填工作区、接取 `quest-first-summary` → 真实运行 completed（201.6s /
  215060 tokens）→ 委托 completed、钱包 +20、指标按 owner 可查；控制台 `play6_res` 购买纸、挂单、取消、
  指标过滤均显示正确状态。角色包用例 30 条，累计 303 条。
- 存留问题修复（2026-11-07）：（1）指标历史行归属：新增启动回填 `metric-backfill`，从 `game-kernel.sqlite`
  的 `game_goals.created_by` 回填 ownerless 指标行；真机重启后 10/10 行全部有 owner。
  （2）工作室无列表：`GET /studios` + `StudioBook.listStudios`；控制台与面板工作室页签改为下拉选择，
  面板直接显示 `RT Studio (rt_auto)` 并可加载共享库存与决议。
  （3）装备购买仍用 prompt：控制台与面板改为内联装备下拉 + `installRef` 输入，控制台/面板真机均完成购买
  （`equipment bought`），不再弹窗。
  （4）市场手续费：卖出按 500bps 向卖家收费（`feeOf`，买家付价、卖家收价−费、费用入回收账户），
  `GET /market/policy` 暴露费率，挂单返回 `feeVc`，控制台/面板显示"卖家手续费 5%"；真机价格 100 的挂单
  `feeVc=5`，取消正常；单测覆盖 100→95 结算。角色包用例 32 条，累计 305 条。
- 审计修复与真实手续结算（2026-11-07）：（1）发现并修复市场**部分付款风险**：买家余额只够卖家净额、
  不够含手续费总价时，旧实现可能先付卖家再在手续费腿失败；现在成交前预检 `balance >= price`，
  并以用例锁定"余额 95/价格 100 时双方余额与挂单均不变"。（2）角色列表补充 `walletVc` 与
  `ownedEquipmentCount`，控制台/面板角色表显示 VC 与装备数；新增 `GET /characters/:id/owned-equipment`。
  （3）两端委托表不再展示必然失败的"接取"按钮：职业不符显示"职业不符"、信用不足显示"信用不足"（含下限）。
  （4）面板商店材料下拉只列材料、装备下拉只列装备。真机手续费结算（真实资金）：`play5_res` 先完成
  `quest-auto-summary`（钱包 16→36），购买 `play6_res` 价格 20 的纸：买家 36→16、卖家 10→29（净得 19，
  手续费 1），挂单 `feeVc=1`。角色包用例 33 条，累计 306 条。
- 并发审计与互斥修复（2026-11-07）：逐项复现"先读后写"竞态并加进程内按键锁（`KeyedLock`）：
  （1）同一挂单被两个买家并发购买会**双卖**；锁后宿主真机并发请求一成一败（200 / 400 "is sold"），
  卖家只入账一次。（2）同一委托两个完成调用会重复扣精力/涨熟练；锁后只应用一次（精力 70、奖励 20 各一次）。
  （3）同一合同两次结算会重复支付；锁后只付一次（worker 50 / reviewer 20）。（4）同一卖家同一材料并发
  挂单会凭空多出货；库存锁后只有一单成功。（5）并发购买可突破库存容量；库存锁后只有一单成功（wood 15、
  余额 55）。（6）同一决议并发批准会重复付款；锁后只付一次（成员 10、工作室余额 10）。此外，已实现但无界面
  入口的 `owned-equipment` 补上控制台/面板"查看装备"（显示 slot 与耐久）。角色包用例 40 条，累计 313 条。

## 12. 职业即 preset 与身份复用（2026-11-07 纠偏）

职业不再由游戏自建，身份不再由游戏复制。

| 环节 | 事实 |
| --- | --- |
| 职业名单 | `@veren/game-bundle` 的 `presets.patch.yml` 经 `@deepseek-ai/dsh-agent-preset` 注册 `engineer`/`researcher`/`artisan`/`operator`；`game-character` 的 `ProfessionRoster` 读宿主 `agentPresets` 注册表，游戏内不再有职业表 |
| 职业校验 | 创建角色、接委托前都要求该 id 是宿主已注册且未 broken 的 preset；未知职业返回 `422 GAME_RULE_REFUSED` |
| 身份来源 | 角色行只存游戏态；姓名与职业每次读自 `agent-person`，`game-character` 把 `agent-person` 写成 `inject` 硬依赖，缺它不激活 |
| 在岗校验 | 读取/写入前 `agent-person.read({ id })`；不存在 `404 GAME_NOT_FOUND`，已离职 `403 GAME_FORBIDDEN` |
| 第二职业 | 经 `agent-person.update` 追加职业集合，不写本地列 |
| 执行面 | worker 用该 person 的 `primaryProfession` 作为 `agentPreset` 启动会话，并按该人绑定，绑到别人即拒绝 |

写操作身份仍按「运算符令牌 → 宿主浏览器会话 Cookie → 拒绝 401」解析，请求体里的 `personId/owner/seller/buyer/worker/reviewer` 不参与授权。

### 本轮踩到并修掉的真实问题

1. **服务键取不到**：`ctx.get('agentPerson')` 返回 undefined；契约 token 实际为 `agent-person`，且必须声明为 `inject` 才能在激活前就绪（软依赖会先激活后缺失）。
2. **线上形态不匹配**：`agent-person.read` 收取 `{ id }` 而非裸 id，裸 id 会伪装成「没有这个人」。
3. **preset 被判 broken**：`tool-fs-search` 与 `tool-todo` 有必填配置，缺项会让整个 preset 不可用；补齐后八个 preset 全部健康。
4. **职业判定不一致**：接委托走的 `stateWithin` 未接身份，读回 `standard`，与角色读到的 `researcher` 矛盾；统一后 researcher 可接 researcher 委托、engineer 委托被拒。

### 真实运行证据

- 真实 person `Game Tester`（primaryProfession=researcher）→ 创建游戏角色，姓名与职业读自宿主，计划 `read→outline→write→cite`；
- 真实运行 completed，证据 `changed this run: summary.md (85 bytes)`，钱包 70、作品 2；
- 接 `quest-plank-order` 被拒：`profession-mismatch (researcher != engineer)`；接 `quest-first-summary` 成功；
- 职业名单端点回读四个游戏 preset 均 `broken: false`。

### 用例

域 13、auth 5、kernel 15、runner 13、character 25（新增身份 3 条 + 职业名单 3 条）、ui 1，合计 **75 条**。仍属数据库/规则级证明，不等于整机验收。

### 仍未验证

1. 浏览器 Cookie 路径未做端到端 UI 写入演示（本轮走运算符令牌 + `x-game-person`）。
2. 装备/技能尚未真正削减或追加 Agent 工具白名单；计划已按 preset 生成，工具作用域仍未接线。
3. 装备只校验包存在，未比对 `versionRange`。
4. `check:function-length` 仍报 8 个既有超长函数，全在 `agent-person-ui`、`im`、`app-host` 等无关插件内。

## 13. 工具作用域、版本闸门与浏览器路径（2026-11-07 第二轮）

### 落地的三件事

| 事项 | 事实 |
| --- | --- |
| 计划进入工具作用域 | 新增 `tool-scope.ts`：把计划步骤映射成工具清单（read/write/cite/…），未命名的同域工具进入 `deny`，经 `agent.ctx.tools.restrict({ deny })` 施加在**该 agent 自己的作用域**上；会话结束时释放 |
| 装备版本闸门 | `satisfiesRange`/`compareVersions` 支持 `>= > <= < =` 与预发布段（`0.2.1-rc.2 > 0.2.1-rc.1`）；购买按目录绑定的 `versionRange` 校验，装备时再校验一次；拼错的范围一律拒绝 |
| 浏览器写路径 | 端到端验证：打开外壳入口铸出 `dsh-auth-…` Cookie 后，同一浏览器上下文**不带令牌**写入成功（精力 66→68），冒用他人身份 403 `GAME_NOT_OWNER` |

### 上一轮遗留项的复核

- **人物域“不落盘”是我的观察错误**：它并非 per-record 目录，而是单文件 `storages/agent_person.json`，三个 person（含本轮创建的 `Game Tester`）都在其中；重启后角色与身份仍可读。
- **preset 判 broken** 已在上轮修好，本轮名单回读四个游戏 preset 全部 `broken: false`。

### 本轮的运行证据

- `Game Tester`（researcher）计划 `read→outline→write→cite`，按该计划施加工具限制后真实运行仍 `completed`，证据 `written this run: summary.md (1135 bytes)`；
- 同一 person 再次运行后钱包与作品继续累积，说明限制没有把必要工具裁掉。

### 本轮的用例

域 13、auth 5、kernel 15、runner 18（新增工具作用域 5 条）、character 28（新增版本 3 条）、ui 1，合计 **80 条**。

### 本轮仍未验证

1. **工具清单的运行时回读**：宿主的会话查询接口没有取到工具名列表（`sessionProbe` 为空），因此「限制生效」的证据目前是“限制后真实运行仍能完成 + 单测覆盖 deny 集合”，不是直接读到被裁掉的工具名。
2. 装备/技能的**追加**能力（把资产插件真正挂进会话工具集）仍未做，目前只有裁剪。
3. 面板（`game-ui`）尚未展示 `/plan` 与工具限制结果。

## 14. 工具作用域可观测与资产追加（第三轮）

### 这次的落地

| 事项 | 事实 |
| --- | --- |
| 作用域可观测 | 执行者把每次运行的计划作用域记成 `ToolScopeRecord`（allowed/denied/granted/refused/visibleBefore/visibleAfter/note），运行器缓存到服务层并新增 `GET /game/api/runs/:id/tool-scope` |
| 拒绝清单按真实工具名 | `tools.restrict` 拒绝未知名字，因此先读该作用域真实可见的工具；首回合前读不到时，从拒绝信息里学到全部真实名字再重试 |
| 资产追加工具 | 计划资产带 `capability`（来自服务端目录绑定），`write-files`/`shell-access`/`web-access`/`read-only` 各自把对应工具追加进允许集，其余工具仍被拒 |
| 失败不伪装 | 限制被拒或被二次拒时写进 `note` 并如实暴露，绝不当作已施加 |

### 第三轮运行证据

`Game Tester`（researcher，计划 `read→outline→write→cite`）一次真实运行返回：

- `allowed`：apply_patch、edit、fs_read、fs_search、glob、grep、read、todo_write、web_fetch、web_search、write
- `denied`：bash、jobs、pwsh
- `note`：`denied 1 real tool(s)`（真实生效的是 `pwsh`，另两个名字本部署没有，被跳过而不是谎报）
- 该运行仍 `completed`，证据 `changed this run: summary.md (1215 bytes)`

### 这一轮踩到并修掉的坑

1. 计划里的工具名是虚构的（`bash`/`jobs` 在本部署不存在）→ 改为先取真实可见工具名，再求交集；
2. 首回合前 `definitions()` 为空 → 从 `tools.restrict` 的拒绝文本里学真实名单并重试；
3. 记录在 worker 内存里，跨重建丢失 → 升到 service 层缓存；
4. `agent.ctx` 在测试桩里不存在导致崩溃 → 读取时做防御。

### 第三轮用例

域 13、auth 5、kernel 15、runner 19、character 28、ui 1，合计 **81 条**。

### 第三轮仍未验证

1. 首回合之前无法直接枚举工具，只能靠「拒绝文本学习 + 事后回读」证明，`visibleAfter` 仍为空（宿主在派发时尚未挂载工具面）。
2. 资产追加目前只影响允许集，没有把资产插件真正挂进会话；`granted` 在无资产的计划下恒为空。
3. 面板仍未展示工具作用域结果。

## 15. 装备真正改变工具作用域（第四轮）

### 为什么这一轮有说服力

上一轮只能证明「计划算出允许集」，装备是否真的改变运行能力仍未被验证。这一轮补了一件**真授予 Shell 的工具**，并修掉暴露出来的三个缺口。

| 缺口 | 现象 | 修复 |
| --- | --- | --- |
| 能力按包名索引 | 装的是 `Shell workbench`，计划里却是 `web-access` | 三个装备共用 `@deepseek-ai/dsh-fs`，映射被后写覆盖；改为按物品标签优先、包名兜底 |
| 计划落库丢资产 | `RunPlan` 只存 steps，资产与技能在持久化时丢失 | `RunPlan` 增加 `assets`/`skills`/`refused`，planner 写入、worker 重建 |
| 工具名每次靠失败学习 | 每次首派发都要先被拒绝一次 | `KnownToolCache` 记住真实工具名，跨派发复用；并删掉目录里不存在的 `jobs` |

### 真机证据（同一角色，装与不装对比）

装备 `Shell workbench`（capability `shell-access`）后：

- 计划资产：`Shell workbench:shell-access`
- 工具作用域变化：`pwsh` 从 **denied** 变为 **allowed**（允许集从 11 项扩到 12 项）
- 两次运行均 `completed`，说明扩展后的作用域仍是可执行的真实环境

### 第四轮用例

域 13、auth 5、kernel 15、runner 20、character 28、ui 1，合计 **82 条**。

### 第四轮仍未验证

1. 重启后首次派发仍拿不到工具清单（`the scope exposes no tool list yet`），要等一次学习；`visibleAfter` 依旧为空。
2. 资产追加仍只影响允许集，没有把资产插件挂进会话本身。
3. 面板未展示计划与作用域。

## 16. 工具目录可读与面板展示（第五轮）

### 落地的两件事

| 事项 | 事实 |
| --- | --- |
| 工具目录在派发时可读 | 改读 `tools.definitions()` 的全局视图，首次派发就拿到 **38 个真实工具名**（`visibleBefore` 非空），不再只靠拒绝文本学习 |
| 面板新增「计划与工具」页签 | 显示计划步骤、计划资产（含 capability）、允许/装备追加/被拒三组工具与说明；读不到作用域时如实写「重启后未记录」而不是空白 |

### 这一轮抓到的真 bug

1. **读作用域键需要注入**：直接 `agent.ctx.scope` 抛 `cannot get property "scope" without inject`，改为读全局视图；
2. **取错运行**：指标接口按创建时间升序，面板取 `data[0]` 拿到的是最旧那次，作用域早被清空——改为取最后一行；
3. **effect 依赖不稳定**：依赖 `data.metrics` 数组引用导致每次刷新重取、页面一直「加载中」——改为依赖长度；
4. **空值未判**：`scopeBody.data` 为 `null` 时仍读 `.note` 抛错，被我的「失败必须可见」改动抓出来，已修；
5. 工程门禁反噬自己：本轮一度让 `applyPlanScope`（42 行）与 `GamePanel`（32 行）超长，已按职责拆成 `restrictTo`/`tryRestrict`/`useScopeOf`/`actorValue`/`actionsOf`。

### 真机证据

- 页签列表：角色、委托、商店、市场、指标、工作室、**计划与工具**（7 个，无 JS 错误）；
- 页签内容：`read → outline → write → cite · token 1000000`，资产 `Shell workbench:shell-access`；
- 宿主侧同一角色运行返回 `granted: [bash, pwsh]`，运行 `completed`。

### 第五轮用例

域 13、auth 5、kernel 15、runner 20、character 28、ui 1，合计 **82 条**；游戏各包无超长函数。

### 第五轮仍未验证

1. `visibleAfter` 仍与 `visibleBefore` 相同：全局视图不含作用域过滤后的结果，真正的「裁剪后清单」尚未读到；
2. 面板的三组工具在重启后为空（运行器作用域是内存态），需要把作用域持久化才能长期展示；
3. 资产追加仍只影响允许集，未把资产插件挂进会话。

## 17. 工具作用域持久化（第六轮）

### 做了什么

上一轮面板在重启后必然是空的，因为作用域只存在内存里。这一轮把它变成**只追加的运行事实**。

| 事项 | 事实 |
| --- | --- |
| 内核新增事实接口 | `recordFact(runId, kind, payload)` 与 `lastFact(runId, kind)`，复用已有的 `game_run_events` 只追加表，不新增表 |
| 派发即落盘 | runner 在 `kind === 'dispatched'` 时把 `ToolScopeRecord` 以 `run.toolScope` 写入；写失败只告警，不影响运行 |
| 查询先内存后落盘 | `toolScopeOf` 先看本进程记录，没有再读持久事实，因此重启后仍能回答 |
| 面板按「最近一次有记录的运行」渲染 | 指标接口按时间升序且历史运行没有该事实，改为从后向前找第一条有作用域的运行 |

### 第六轮真机证据

1. 运行 `run_cec338fb-3f95-4dfb-a4ea-13817c8099a6` 派发后落盘；
2. **杀掉宿主并重启**，再查同一次运行：`visibleBefore/After` 各 38 个工具、`granted: [bash, pwsh]`、`allowed` 12 项，内容与重启前一致；
3. 面板「计划与工具」重启后完整显示：计划步骤、`Shell workbench:shell-access`、允许 12 项、装备追加 `bash, pwsh`、说明 `no visible tool is outside the plan`。

### 本轮修掉的问题

- 面板取「最新运行」时命中的是旧运行（无事实）→ 改为扫描最近一条带作用域的运行；
- 事实接口的读法（`lastFact`）本身要能区分「没有记录」与「记录为空」，用 undefined 与空对象分开。

### 第六轮用例

域 13、auth 5、kernel 16（新增事实持久化 1 条）、runner 20、character 28、ui 1，合计 **83 条**；游戏各包无超长函数。

### 第六轮仍未验证

1. `visibleAfter` 与 `visibleBefore` 仍相同：全局视图不含作用域过滤结果，真正「裁剪后清单」还没读到；
2. 资产追加仍只影响允许集，未把资产插件挂进会话；
3. 历史运行（本轮之前）没有作用域事实，面板对它们只能显示说明行。

## 18. 身份、结算与并发（第七轮：P0 一至三）

### 18.1 本轮只认三件事

1. **身份只能来自宿主**：浏览器 Cookie（宿主签名）证明浏览器被本宿主放行；`x-game-session` 指明页面代表的宿主 agent 会话；人↔会话绑定归 agent-person，人从宿主读出。`x-game-person` 降级为一致性声明：与绑定不一致直接 403。没有可验证身份时一律 401，绝不回退成任何伪造身份。
2. **结算只认业务关系**：委托必须已被该角色接取（`QuestState.status='taken'`）、同一业务只允许一次终局与一次奖励（账本唯一键 `(kind,business_id)`，与 runId 数量无关）；合同校验 `accepted` 且金额只来自合同行并复用托管分账/退款；项目校验 owner 与 `open`。失败运行写失败结算事实，重放仍是失败。
3. **并发靠数据库条件更新**：市场买卖/取消共用一条状态谓词（`affected===0` → 冲突），钱包余额带 `version` CAS 与有限重试，写入日志唯一键改 `(scope,business_key)`。

### 18.2 真机证据（稳定节点 3080，2026-11-08）

用真机 `storages/agent_person_binding/bindings/session-faed1353-0758-4b69-a31f-ef87b37d5a70.json`（宿主在 `agent/created` 时按策略写入的真实绑定：该会话 → `agent_b2913013…`）与宿主真实签名密钥铸造的 `dsh-auth-*` Cookie，逐条验证：

| 请求 | 结果 |
| --- | --- |
| `GET /game/character/api/session`（无 Cookie） | 401 `GAME_AUTH_REQUIRED` "the host browser session is not authenticated" |
| 有 Cookie、无会话头 | 401 "the request does not name the host session it acts for"（证明 Cookie 已通过校验，才走到会话头） |
| 真 Cookie + 真实绑定会话 | 200 `{source:'browser', personId:'agent_b2913013…', canActForAny:false}` |
| 同上但 `x-game-person: agent_forged` | 403 `GAME_NOT_OWNER` "…cannot act for the claimed agent_forged" |
| 同上去读他人钱包 | 403 `GAME_NOT_OWNER` |
| 伪造签名密钥的 Cookie | 401 "not authenticated" |
| 真 Cookie + 未被绑定的会话 | 401 "no agent-person is bound to host session …" |
| 浏览器写 `POST /characters`（真 Cookie + 绑定会话） | 200，创建的角色属于被绑定的人；随后 `GET /characters` 只返回这一条、钱包 200 |
| 操作者令牌 + `x-game-operator-target` | 200 `{source:'operator', canActForAny:true}`（显式管理面） |

同一轮真机还验证了「接取并派发」是**一条持久命令**：`POST /game/api/quests/quest-auto-summary/run` 一次返回 goal + run（`state=dispatched`，真实 agent 会话 `session-faed1353…`，宿主写入的绑定见上）。杀掉宿主后该运行按"会话消失且租约过期"转重试（`attempt=2`，新会话），即恢复路径按设计工作；结算账本在下一次真实验收前为空，故本轮**不**宣称真机结算已跑通。

### 18.3 测试与门禁（全部为实际命令输出）

- `plugins/game-character`：7 文件 / **56 通过**（含新增 `settlement.spec.ts` 9 条、`concurrency.spec.ts` 7 条、`identity-http.spec.ts` 6 条真实 HTTP 身份用例、重写的 `principal.spec.ts` 12 条）；
- `plugins/game-runner`：3 文件 / **21 通过**；`plugins/game-kernel`：1 文件 / **16 通过**；
- `pnpm --dir plugins/game-character typecheck`、`build` 通过；三包 `dist` 已重建并被真机加载；
- `node scripts/check-function-length.mjs`：游戏包 0 命中（全仓 11 处既有超长函数在 agent-person-ui/im/mail，非本轮引入）。

### 18.4 本轮修掉的真实缺陷（逐条对得上证据）

| 缺陷 | 修法 |
| --- | --- |
| 浏览器身份来自 `x-game-person` 头，可任意伪造 | 身份改为 宿主 Cookie + `x-game-session` → agent-person 绑定；`x-game-person` 只做一致性校验，冲突 403 |
| 读接口对所有人开放，私有数据无隔离 | 路由表改成 `public` / `private` 两级；私有读按主体校验（他人钱包/作品/合同/运行一律 403），只有目录、市场挂单、公开委托列表开放 |
| `Goal.createdBy` 取自请求体 | runner 与 character 共用同一 `resolvePrincipal`；`createdBy` 只能等于认证主体（操作者除外），否则 403 |
| 结算只信 payload 的 worker/passed/questId | 委托校验 `taken`+归属、合同校验 `accepted`+当事人、项目校验 owner+`open`；业务键唯一，换 runId 不能再领 |
| 合同"结算"只改状态、不付钱 | 复用 StudioBook 托管分账/退款（新增事务内入口 `settleContractWithin`/`ContractBook.settleWithin`） |
| 失败运行不写结算事实、重放可能变成功 | `kernel.verify` 的 delivery 改为按真实 verdict 构造；失败分支在同一事务写 outbox `passed=false`；`verifyRun` 删除"先 settle 再 replay"双路径 |
| 市场 findOneBy+整行 save，可双卖 | 条件更新 `{id,status:'open'}` → `affected===1` 才算成交，否则 409 |
| 钱包 read-modify-save，无版本保护 | `wallet_accounts.version` + CAS 更新 + 有限重试；余额非负在事务内判断 |
| 幂等键全库唯一、可被他人抢占 | journal 唯一键改 `(scope, business_key)`；市场族已按主体传 scope |
| 资源 id 由可预测 requestId 拼出 | listing/item/studio/decision/contract id 全部改服务端随机 id，requestId 只作幂等键 |
| 旧库缺列/留旧索引 | 启动时 `repairLegacySchema`：补 `journal.scope`、`wallet.version`，删旧全局唯一索引并建复合索引 |

### 18.5 仍未关闭（下一轮必须做，不能宣称完整验收通过）

1. **P0-4 UI 契约**：面板仍在用旧契约（`metadata.questId`、手填 actor/token、`installRef`、`checkWorkspace`、两个请求拼"接取+派发"）。已交给专人按新路由表重建，并接 `x-game-session`（会话 id 只能来自框架 session 作用域绑定）。
2. **P0-5 技能与装备不改变真实能力**：技能仍未参与工具面/预算/验收；装备仍只改 allow/deny，没有装配真实插件；`visibleAfter` 仍等于 `visibleBefore`；多个装备共用同一个 `@deepseek-ai/dsh-fs` 却声称不同能力。
3. **P1 resume/泵/生命周期**：`HostWorker` 重启后仍偏向新建会话、pump 无 busy guard、`complete` 未校验 lease/attempt/session 所有权、`releaseAll` 无调用者。
4. **P1 验收安全**：快照/验收未处理 symlink/reparse point；"文件变化"仍被当作验收通过的唯一依据；起步包按 personId 的一次性约束尚未用数据库唯一键表达。
5. **并发残余**：journal 作用域只接入市场族，其余写仍是全局 scope（跨主体同键会误拒，不会重复扣款）；生产 DataSource 未开 WAL/busy_timeout；库存扣减使用裸 SQL 固定物理表名。
6. **真机结算**：本轮真机只跑到"派发 + 重启重试"，没有一次完整"验收→结算"的真机记录（包级 11 条结算用例已覆盖，但真机记录留待下一轮）。

## 19. UI 契约重建与服务端补齐（第七轮后半）

### 19.1 面板按新契约重写（`plugins/game-ui`）

| 事项 | 落地 |
| --- | --- |
| 身份 | 面板根壳（main/keyed/root）在同一 `slots.inject('main')` 里先声明 `game.panel`（`single`/`session-maybe`）再注册主体；主体只从框架标准 prop `sessionId` 取宿主会话 id，每请求带 `x-game-session`。全文件已无 token/localStorage/手填身份 |
| 我是谁 | `GET /session` 决定「主体 + 有没有角色」；删除 actor 下拉与手填 token |
| 无会话 | 只渲染"请先打开一个会话"，没有页签、没有写入口，也不发任何请求 |
| 委托 | `POST /game/api/quests/:id/run` 一条持久命令完成"接取 + 派发"，不再由 UI 拼两个请求 |
| 入口完整 | 建角色/休息/学习/制作/买材料/买装备/装备/卸下/维护/委托/市场挂单·购买·取消/工作室创建·合同 create·fund·accept·settle·决议审批 |
| 不填内部 id | 商店按目录 `equipment` 渲染（不填 `installRef`）；合同 worker/reviewer 从新路由 `GET /persons` 下拉选，离职者不出现，没有可输入 id 的输入框 |
| requestId | 一处 `newRequestId()` 用 `crypto.randomUUID()`，不再用时间戳，也不参与资源 id |

### 19.2 服务端补齐

| 缺口 | 修法 |
| --- | --- |
| 初始委托没有实例 | 新增 `seed.ts` 的 `seedQuests(source)`，启动时幂等播种 `SERVER_CATALOG.quests`（已存在的行跳过） |
| 委托个人状态不可达 | `/quests` 改 private，带 `?personId=` 时校验主体后返回该角色的真实 status |
| 合同要手填他人 id | 新增 private `GET /persons`：只暴露 `{id,name,profession,professions,departed}` 目录数据，不含任何私有游戏态 |
| 旧库结构落后 | 启动 `repairLegacySchema`：补 `game_write_journal.scope`、`game_wallet_accounts.version`，删旧全局唯一索引、建 `(scope,business_key)` 复合索引 |
| 过期 verifying 无恢复路径（真机抓到） | 泵新增 `verifyStalled`：`verifying` 且租约过期的运行由泵验收一次；验收拿不到结论才转重试。同时 `reapDeadSessions` 不再给 `verifying` 续租 |
| `@veren/game-character` 只是 peer 却被运行时 import | 移到 `game-runner` 的 `dependencies`，`check:src-artifacts` 转 clean |

### 19.3 真机证据（稳定节点 3080，2026-11-08 15:2x）

- `GET /quests`（真 Cookie + 真实绑定会话）返回 **8 条种子委托**（`quest-artisan-order:open, quest-auto-summary:open, …`）；
- `GET /persons` 返回 3 位在职人员（Ada / Game Tester / Grace），无私有游戏态；
- `GET /characters` 只返回主体自己的角色；`GET /session` 同时返回主体与角色；
- **过期 verifying 恢复真的发生了**：`run_48f82831…` 从 `verifying` 转 `dispatched`（attempt 3），`last_error = "a stalled verification could not reach a verdict"`，说明泵按租约主动验收并转重试，不再无限续租；
- 旧库结构修复经 `PRAGMA` 核对：`game_write_journal` 已有 `scope`、`game_wallet_accounts` 已有 `version`、旧 `game_write_journal_key_uq` 已消失、`game_settlement_business_uq (kind,business_id)` 已建。

### 19.4 测试（实际命令输出）

| 包 | 结果 |
| --- | --- |
| `plugins/game-character` | 7 文件 / **56 通过** |
| `plugins/game-runner` | 3 文件 / **21 通过** |
| `plugins/game-kernel` | 1 文件 / **16 通过** |
| `plugins/game-ui` | 2 文件 / **17 通过**（面板行为 16 + locales 1） |
| `packages/game-domain` | **13 通过**；`packages/game-auth` **5 通过** |
| 合计 | **128 条** |

门禁：`check:plugins` 95 manifests 通过；`check:locales` 87=87；`check:hardcoded-labels` 0；`check:four-states`、`check:src-artifacts`、`check:docs`（268 篇/26 条声明）通过；`check:function-length` 游戏各包 **0 命中**（全仓 11 处为 agent-person-ui/im/mail 既有问题）。

### 19.5 仍未关闭（不得宣称完整验收通过）

1. **P0-5 技能与装备仍未改变真实能力**：技能不参与工具面/预算/验收，装备仍只改 allow/deny 而未装配真实插件，`visibleAfter` 仍等于 `visibleBefore`；多个装备仍共用同一个 `@deepseek-ai/dsh-fs` 却声称不同能力。
2. **P1 运行与生命周期**：`HostWorker` 仍偏向"会话不在就新建"而非经正式路径恢复；pump 没有全局串行 guard（`verifyOnce` 只防同 run 重入）；`complete` 仍未校验 lease/attempt/session 所有权；`releaseAll` 仍无调用者。
3. **P1 验收安全**：快照/验收未处理 symlink/reparse point；"文件变化"仍被当作验收通过的唯一依据；起步包的一次性约束仍只靠 journal 键，未用数据库唯一键表达。
4. **并发残余**：journal 主体作用域只接入市场族，其余写仍用全局 scope（跨主体同键会误拒，不会重复扣款）；生产 DataSource 未开 WAL/busy_timeout；库存扣减是裸 SQL 固定物理表名。
5. **真机端到端只到"派发 + 恢复 + 读取"**：还没有一次真机上"验收 → outbox → 结算 → 钱包增加"的完整记录；包级 9 条结算用例覆盖了该路径，但真机记录留待下一轮。
6. 浏览器侧没有自动化 e2e（本工作区无 playwright/test:web 目标），面板正确性目前由 17 条行为测试 + 真机接口证据支撑，最终仍需人工在浏览器里点一遍。

## 20. 能力真实化、运行恢复与验收安全（第八轮：P0-5 与 P1 两部分）

> 本节取代 §18.5 与 §19.5 中被它明确覆盖的条目；未被提到的条目仍然有效。

### 20.1 P0-5：技能与装备真实改变 Agent 能力

| 事项 | 落地 |
| --- | --- |
| 装备绑定真实包 | 新 `packages/game-domain/src/plugins.ts` 的 `TOOL_PLUGINS`：hammer→`@deepseek-ai/dsh-tool-fs`(read/write/edit)、desk→`dsh-tool-fs-search`(glob/grep)、workbench→`dsh-tool-pwsh`(pwsh)、notebook→`dsh-tool-web`(web_search/web_fetch)、shelf→`dsh-tool-jobs`(job_output/list/kill)，五件互不相同，版本区间 `>=0.2.1-rc.2 <0.3.0`；目录加载期缺绑定即抛 |
| 装配走宿主机制 | `tool-scope.ts#applyPlanScope` 用 `agent.ctx.plugin(真插件模块, config)` 装进该 agent 的 cordis 作用域，`await` fiber 后重新枚举 `ctx.get('tools').schemas(...)`，声明的工具名不在即抛 `tool-not-registered` |
| 失败即停 | 8 种结构化 `ToolScopeError`（tool-unavailable / step-unknown / plugin-unavailable / install-failed / tool-not-registered / enumeration-unavailable / scope-unavailable / restrict-failed）；`dispatch` 在 `followup` 前 `await applyPlan`，抛错由内核记 retry/failed，不再带病执行 |
| 技能真实规则 | 新 `packages/game-domain/src/skills.ts`：L1 加方法步骤、L2 提 token 预算（基点）、L3 解锁内容检查；删掉 `plan.ts` 里永不命中的 `skill:<id>:N` 比较 |
| 技能改变验收 | planner 把技能检查按验收文法追加进持久 acceptance（`file:<path> | contains:<要求>`），由 `FileVerifier` 做内容级检查 |
| 对比证据 | `game-runner/tests/capability.spec.ts` 7 条：无装备 `allowed=['todo_write']` vs 有装备 `['edit','read','todo_write','web_fetch','web_search','write']`；技能三档 steps/tokenBudget 不同；同一文件验收 true/false 不同 |

**真机证据（3080，2026-11-08）**：新角色（researcher，起步 30 VC）买 Basic hammer(10) + Field notebook(18)、装备后执行 `quest-first-summary`（工作区 `artifacts/game-e2e-2`）：

- `/characters/:id/plan`：steps `read → outline → write → cite`，assets 含两件装备及其 capability；
- 该运行的 `toolScope` 记录：`plugins: ["@deepseek-ai/dsh-tool-fs","@deepseek-ai/dsh-tool-web"]`，`granted: [edit, read, web_fetch, web_search, write]`，`denied: [glob, grep, job_kill, job_list, job_output, pwsh]` —— 真实工具面由装备决定，不是只改白名单；
- 运行 `completed`，证据 `written this run: summary.md (239 bytes)`，outbox `delivered`，结算行 `business_id = quest-first-summary@agent_cd92cd44…`，钱包 30−28+20 = **22**（与实测一致）。

经济后果（有意保留，属数值平衡而非缺陷）：研究员的入门任务装备成本 28 VC ≤ 起步 30 VC；工程师类任务需 shell 等装备（≈55 VC），必须先用其它职业攒钱——"能力真实"的必然结果，价格与起步 VC 本轮未改。

### 20.2 P1：运行恢复、泵串行与生命周期释放

| 事项 | 落地 |
| --- | --- |
| 恢复走正式路径 | `recovery.ts`：活 agent → `sessionController.resolveAgent`（持久化重载）→ `agents.resume`；**只有 `session/not-found` 才新建**，其它错误抛 `SessionRecoveryError` 并转 retry/fail；每次派发写 `run.session` 事实（kind: live/resumed/created/created-after-missing） |
| 泵串行合并 | `pump.ts` 的 `SerialPass`（in-flight 合并 + 预约一轮）；`dispatch`/`replayOutbox`/`verifyRun` 各自 in-flight 合并；测试证明 4 个并发 pump 只派发一次（`peakTicks===1`） |
| 所有权围栏 | `fencing.ts`：`RunFence{attempt, sessionId}`；complete/fail/mark*/move/tick 确认全量校验；终局写额外要求有效租约（否则泵无法接管停机后的验收，该分工写在 kernel JSDoc）；新错误码 `GAME_FENCE_STALE`/`GAME_LEASE_EXPIRED` |
| 恢复矩阵 | `pump.ts` 的中英表格 JSDoc + `matrix.spec.ts` 15 条：leased/dispatched/observing/verifying/retryable × 会话在/不在 × 租约过期/未过期 |
| 逆序释放 | `host-worker.ts` 每 run 资源栈（限制、监听器、插件）逆序释放；完成/失败/停止/卸载都释放；`releaseAll` 由泵与 Service 卸载调用，并有"释放后 scope 不再生效"测试 |
| 停止语义 | `RUN_TRANSITIONS` 增加 `dispatched/observing → stopped`；停止不写结算行（产品语义，已如实标注） |

**真机证据（重启组合）**：派发真实运行 `run_d0b08ff9…`（session `session-ffa7d9c7…`）后**杀掉宿主并重启**：

- 重启后同一次运行以**同一个 session id**、attempt 仍为 1 完成并验收（`run.session` 事实 + `run.toolScope` 落盘 + `run.completed` 证据 `summary.md 177 bytes`）；没有新建孤立会话、没有重复派发；
- 结算与 outbox 各一次（`delivered`），钱包只增加一次。
- 说明：这次杀进程时 agent 回合已结束，所以走的是"重启后验收已完成的会话"；"回合仍在进行时恢复 agent"由 `recovery.spec.ts`（6 条）+ `restart.spec.ts`（5 条）覆盖，不是本真机记录。

### 20.3 P1：验收安全与初始资产

| 事项 | 落地 |
| --- | --- |
| symlink/reparse point | `snapshot.ts` 逐级 `lstat`（路径任一祖先是链接即拒），快照跳过链接；`isInsideReal` 用 realpath 复核；`verifier.ts` 命中链接即 `refused (symlink)`；测试覆盖 junction（真实执行）、`..`、绝对路径、UNC；file symlink 用例因当前 Windows 账户无权限 `it.skip`（原因写进测试名） |
| 内容规则 | 验收文法 `file:<path>` / `contains:<文本>` / `json-field:<a.b>` / `absent:<path>` / `human:<理由>`，未知或自由文本一律 fail-closed 人工项；"文件变了但内容不合规则"必须失败 |
| 委托真正用上内容规则 | 两条 summary 委托的 acceptance 改为 `file:summary.md \| contains:notes.md`；真机运行真实通过（agent 写出的 239 字节 summary 引用了 notes.md） |
| 起步包一次性 | 新 `game_starter_grants(person_id PRIMARY KEY)`；换 requestId 第二次 `GAME_CONFLICT` 且钱包/材料不变 |
| 旧库迁移 | 启动 `backfillStarterGrants`：为早于授予表的角色行**只补记授予、不付钱**（否则恢复路径会把旧行当"创建中断"再付一份） |
| 配方耗时 | `craftWithin` 让 `recipe.inputs.timeMs` 生效：返回 `readyAt`，`game_craft_cooldowns(person_id PK)` 记录冷却，提前制作 `GAME_RULE_REFUSED` |
| 工作室参与方 | 建合同/加成员时校验 person 存在、未离职、且是工作室成员（`StudioBook` 可选 `IdentityBook`） |
| 清理 | 删除 23KB 旧 HTML 控制台 `ui.ts`、死代码 `character.ts`（585 行，第二套实现）与 `lock.ts`；`check-dead-exports` 通过 |

**真机抓到的缺陷（本轮修复）**：真机探针触发了旧角色的二次起步包（权限查询探针 → `POST /characters` 命中 legacy 行的恢复路径，钱包 30→60、材料各 +2）。根因是"早于授予表的角色行"与"创建中断"不可区分。修法：启动迁移先为 legacy 行补记授予（不付钱），恢复路径只对真正的中途崩溃补发。已回滚测试节点上的双份资产（钱包 60→30、paper/wood 4→2，version 递增），并加 `tests/starter-backfill.spec.ts`（2 条）钉住；重启后再调 `POST /characters` 真机验证：**钱包仍为 30、材料仍为 2/2**。

### 20.4 结算业务键按角色（本轮修正）

委托结算的业务键原为 `quest:<questId>`，导致**同一委托只能被一个角色结算一次**（第二个角色会撞 `GAME_SETTLE_CONFLICT`），与世界委托可重复的设计冲突。现改为 `quest:<questId>@<worker>`（合同/项目本身唯一、按自身 id，无业务运行按 runId）。真机验证：两个不同角色分别完成 `quest-first-summary`，账本两行 `…@agent_cd92cd44…` 与 `…@agent_ecd5b0dc…`，各 +20 VC。

### 20.5 测试与门禁（实际命令输出）

| 包 | 结果 |
| --- | --- |
| `packages/game-domain` | **20 passed** |
| `packages/game-auth` | **5 passed** |
| `plugins/game-kernel` | **29 passed / 1 skipped** |
| `plugins/game-runner` | **80 passed / 1 skipped** |
| `plugins/game-character` | **76 passed** |
| `plugins/game-ui` | **17 passed** |
| 合计 | **227 passed / 2 skipped** |

门禁：`check:plugins` 95 manifests 通过；`check:entries` 152 entries 可加载；`check:src-artifacts` clean；`check:dead-exports` 无未用导出；`check:docs` 268 篇/26 条声明；`check:locales` 87=87；`check:hardcoded-labels` 0；游戏各包 `check:function-length` **0 命中**。本次所有改动文件均 ≤300 行（kernel/runner 拆分见 §20.2，character 拆分：`service.ts` 282、`account-surface.ts` 193、`startup-support.ts` 154、`config.ts` 37、`entities/` 9 个文件最大 159）。

### 20.6 本轮后仍未关闭（如实）

1. **`AssetBook.revise` 不校验作者，且整个 `asset.ts` 从未被构造/导出**（死代码）：要么删除该模块，要么接线并补 owner 校验——需产品决定是否存在"资产修订"玩法。
2. **停止（stopped）不写结算事实**：目前停止不退款、不扣精力；若产品要"中途停止=失败结算/退款"，需改状态机与结算语义。
3. **浏览器端到端仍靠人工**：本工作区无 playwright/test:web 目标，面板由 17 条行为测试 + 真机接口证据支撑；浏览器里点一遍（登录 3080 → 打开会话 → 侧栏游戏图标）仍是交付前的最后一道人工验收。
4. **journal 主体作用域只接入市场族**；其余写仍是全局 scope（跨主体同键会误拒，不会重复扣款）。
5. **生产 DataSource 未开 WAL/busy_timeout**，高竞争下合法写可能返回 `GAME_CONFLICT`（安全但需客户端重试）；库存扣减使用裸 SQL 固定物理表名。
6. **两个 `it.skip`**：当前 Windows 账户无创建 file symlink 权限（junction 用例真实执行，symlink 用例跳过并写明原因）。
7. **经济数值**：入门装备成本与起步 VC 的平衡未调（研究员 28/30 可玩；工程师 55 需先攒钱），属设计选择，不是缺陷修复项。

## 21. 真实玩家闭环与最终收尾（第九轮）

> 本节是最终交付证据：一个玩家只通过正式 UI 出生、工作、成长、装备、制作、交易、合作、休息，重启后继续；取消可恢复，钱货一致，无重复奖励。所有数字均为本轮实测，不写"全部通过"的笼统结论。

### 21.1 真实浏览器闭环（Edge + playwright-core，只用 `deepseek\.dsh` 稳定节点）

脚本：`scripts/game/loop-stage1.mjs` … `loop-stage10.mjs`（每步截图在 `artifacts/game-browser/`，结构化证据在同名 `.json`）；面板侦察 `panel-recon.mjs`、退出复核 `browser-e2e.mjs`。**没有一条结论来自直接调接口**——接口请求只作为网络日志被记录。

| 验收步骤 | UI 操作 | 实测结果 |
| --- | --- | --- |
| 1 身份来自宿主 | 打开会话 → 侧栏"游戏" | 面板显示"当前身份: agent_b2913013…"，请求全部带宿主 `x-game-session: 6e60782a…`；玩家无法编辑身份；伪造 id 403（`GAME_NOT_OWNER`）、未绑定会话 401、伪造 cookie 401（`identity-probe.mjs`） |
| 2 出生一次 | 角色页 → 职业选 researcher → 创建 | 钱包 30 VC、paper×2/wood×2、熟练度 researcher 0；刷新/重进不再发放；旧库迁移 `backfillStarterGrants` 只补记不付钱（重启后再点创建，钱包仍 30） |
| 3 接委托→真实 Agent 完成 | 委托页 → "接取并运行" | 运行 `run_783b93a7…` **attempt 1 completed**，证据 `written this run: summary.md (4907 bytes)`，工作区 `deepseek\deepseek-harness`，指标：1 次、成功 1、158854 ms、160959 tokens |
| 4 结算一致 | 刷新面板 | 精力 80→70、专注 500、信用 100→108、心情 63、钱包 2→22（+20）、熟练度 researcher 0→2、交付作品 1 条（goal id + 工作区 + 证据） |
| 5 装备/技能改变真实能力 | 商店买 hammer(10)+notebook(18)、装备；学 note-taking | 运行 `toolScope`：`plugins ["dsh-tool-fs","dsh-tool-web"]`、`granted [edit,read,web_fetch,web_search,write]`、`denied [glob,grep,job_*,pwsh]`；学技能后 `计划.消除的风险: unsupported-claims`（此前为空），材料 paper 2→1 |
| 5b 制作与冷却 | 商店 → 制作 recipe-summary，再点一次 | 第一次成功（精力 70→65、paper→0、summary×1）；第二次 `GAME_RULE_REFUSED — cannot craft recipe-summary before <ts>`（配方 cooldown 真实生效） |
| 6 工作室与托管 | 工作室 → 创建 → 加执行者 Game Tester、验收人 Econ Probe → 出资 20 → 建 2 VC 合同 → 注资 → 取消合同 | 成员显示 owner/reviewer/worker；注资后钱包 **2→0**（进托管）；取消后提示"合同已取消，托管资金已退回"、钱包 **0→2**；对 10 VC 合同的注资被 `GAME_INSUFFICIENT_FUNDS` 拒绝且余额不变 |
| 7 市场钱货一致 | 市场 → 挂出 paper 1@5 → 取消 | 挂单出现（state open），取消后 state cancelled；钱包不变、库存回滚（策略真机复核） |
| 8 重启恢复 | 杀掉宿主进程并重启 → 重开面板 | 角色（精力 65/信用 108/钱包 2/熟练度 2/库存 paper×0 summary×1/技能 L1/装备两件）、委托 completed、指标、工作室成员、计划（含风险消除）全部仍在；控制台 0 错误 |
| 取消可恢复 | 委托页 → 已接取行"取消委托" → 重新接取 | 提示"委托已释放回开放状态"，同一角色重新接取并跑完（即步骤 3） |
| 休息 | 角色页 → 开始休息 | 精力 80→88（`03-rest.png`） |

### 21.2 闭环抓到的真实缺陷（都是接口测试没抓到、浏览器点出来的）

1. **按职业建角色必失败**：`IdentityBook.grantProfession` 调宿主 `update` 时传裸 id，而宿主面收 `{ id, ...patch }` → `no person undefined`（500）。同时修正 `agent-person` 协议类型（`read/update/depart/restore` 与实现一致）、`host-worker` 的 `read` 调用与测试桩。浏览器复测：researcher 角色创建成功。
2. **角色职业被宿主主 preset 覆盖**：`stateWithin` 取的是 `facts.profession`（主 preset），于是 researcher 角色显示 standard、接不了本职委托，且保存时会把角色行职业改回 standard。改为取角色行职业并校验其在本人的职业集合内（不在则 `GAME_RULE_REFUSED`），新增 `character-profession.spec.ts`（2 条）。
3. **默认职业没有入门委托**：默认 person 是 standard，而目录里只有 researcher/engineer/artisan/operator 委托，新玩家出生即无活可干。新增 `quest-first-shift`（standard）与 `PROFESSION_STEPS.standard = [read, outline, write]`（只需基础锤，起步 VC 买得起）。
4. **入门技能的熟练度门槛不可达**：第一份工作只 +2 熟练度，而入门技能门槛是 5。改为 2（第一份工作后即可学第一项技能），`note-taking` 实测可学。
5. **内容验收可被"复述验收项"骗过**：`contains:notes.md` 在没有任何 notes.md 的世界里，agent 把验收项原文抄进 summary.md 就过。改为 `contains:# `（必须有标题的内容检查），不再靠文件名复述。
6. **加成员路由参数错位**：`POST /studios/:id/members` 把 actor 和 studioId 传反 → `GAME_FORBIDDEN — studio … does not hold owner`。修正后浏览器加成员成功。
7. **余额不足返回 500**：钱包 `assertFunded` 抛裸 `Error('insufficient funds')` → `GAME_INTERNAL`。改为结构化 `GAME_INSUFFICIENT_FUNDS`（带 available/amount），浏览器注资超余额时如实显示该码。
8. **验收悬空导致无限重派**（settle-fix 修）：`recordPlan` 对无快照写 `'null'`，读回成 `null` 而非 undefined → 验收器读 `snapshot.files` 抛错 → 被当瞬态错误反复重派，永不出证据；同时"空 workspace"在 worker 与 verifier 两侧解析不一致。修复后：`verifying` 租约到期/验收器抛错都收敛为 `passed=false`（run failed 一次 + outbox 恰好一行 + 结算失败），不再重派。

### 21.3 取消/停止语义（第二节落地）

- 路由（契约与 task-7 完全一致）：`POST /game/api/goals/:id/stop`、`POST /game/character/api/characters/:id/quests/:questId/cancel`、`POST /game/character/api/contracts/:contractId/cancel`、`POST /game/character/api/characters/:id/projects/:projectId/cancel`；body 可带 `{reason}`；重复调用幂等；已交付一律 409 `GAME_CONFLICT`。
- 语义：取消 ≠ 失败 ≠ 成功。委托回到 `open` 可重接；项目保持 `open`；合同在 `funded|accepted` 且无交付时全额退回组织者并置 `cancelled`；pending outbox 转 `cancelled` 终态、replay 永不投递；不写成功结算、不发奖励、不扣精力/信用/熟练度；新增 append-only `game_cancellations`（kind/business_id/actor/reason/goal_id）。
- 测试覆盖五种停止时机：queued / dispatched / observing / verifying / outbox pending（kernel 8 条 + runner 7 条 + character 10 条，含"已交付拒绝""重复幂等""重启后保持""取消后可重接""合同退款 escrow 50→0"）。真机：UI 取消委托后立即释放并重接完成（21.1）。

### 21.4 资产玩法死代码清理（第三节）

删除了无法构造也无法导出的 `plugins/game-character/src/asset.ts` 与 `entities/asset.ts`（`Asset/AssetRevision/AssetUsage` 三张从未使用的表），`CHARACTER_ENTITIES`、barrel 与 `check:src-artifacts` 同步干净。最终游戏没有"看起来有资产系统、实际不可用"的模块；技能/装备都走真实插件与配方（§21.1 第 5 步）。文档中旧的"资产修订"声明按删除处理。

### 21.5 幂等作用域统一（第四节）

18 处 `writer.run` 全部带 `scope: person:<actor>`（市场 3 + 材料/制作/起步包 3 + 装备/技能/维护/休息 4 + 工作室 5 + 合同 3 等）；钱包分录业务键也按主体隔离（`buy:<person>:<requestId>` 等）。新增 `journal-scope.spec.ts` 4 条：两人同 requestId 各买/各建工作室互不占用、同人同键不同参仍 `GAME_IDEMPOTENCY_MISMATCH`；业务级唯一（同一委托/合同只结算一次）未被放宽。

### 21.6 数据库稳定性（第五节）

- ORM 正式选项新增 `sqlitePragmas`（`DEFAULT_SQLITE_PRAGMAS`：WAL / busy_timeout 5000 / synchronous normal），字符库与内核库实测 `{"journal_mode":"wal","busy_timeout":5000,"synchronous":1}`。
- 发现并修复 **唯一索引静默失效**：`indices:[{unique:true}]` 被 ORM 当普通索引建（DDL 无 UNIQUE）。把 character/kernel 的 5 个关键索引改为 `uniques`，启动迁移对旧库"先查重复 → 无重复则 DROP 重建为 UNIQUE，有重复则 `GAME_SCHEMA_REPAIR` fail loud"；新增 DDL 断言测试（`sqlite_master` 含 UNIQUE）与两连接同键只进一行的并发测试。
- 重试策略收敛到 `retry-policy.ts`（仅 SQLITE_BUSY/locked 有限退避，业务拒绝原样抛）；裸 SQL 表名/列名集中到 `table-contract.ts` 并有 metadata 一致性测试。
- 真实文件库并发：市场/钱包（原有 7 条）、合同 settle/fund（2 条，落败方 `GAME_ALREADY_SETTLED`，三方余额只变一次）、Run claim（1 条，两 kernel 抢同一 run 恰好一个成功）。
- 如实记录（未修，越界）：ORM `fromSchema` 仍忽略 `indices[].unique`（`packages/economy-store` 18 个、`packages/forum-store` 26 个索引仍非 DB 唯一）；kernel 共享数据源路径不经过启动修复；极端持续争用 5 次重试后仍可能返回 `GAME_CONFLICT`（安全不双扣）。

### 21.7 身份/计划/装配边界（第六节）

1. `x-game-session` 由宿主渲染作用域提供（21.1 第 1 步真机验证），伪造 cookie/session/person 全部 401/403。
2. `IdentityBook.read/list/personOf` 在宿主无 agent-person 时抛 `GAME_IDENTITY_UNAVAILABLE`（503），不再伪造 `standard` 身份；创建路径 fail loud 且零写入（测试 3 条）。
3. planner 读不到真实角色计划时抛 `GAME_PLAN_UNAVAILABLE`，只有显式 `allowDefaultPlan` 且无角色的内部场景才用保守计划；"读取抛错 → dispatch failed、不建会话、不 followup"有端到端测试。
4. 工具装配任一步失败按逆序卸载已装插件、释放已施加限制，枚举回到安装前（3 条测试）；顺带修掉 `tool-scope.ts` 302 行的超限与无调用者的 `KnownToolCache`。

### 21.8 测试与门禁（实测）

| 包 | 结果 |
| --- | --- |
| `packages/game-domain` | 20 passed |
| `packages/game-auth` | 5 passed |
| `plugins/agent-person` | 25 passed |
| `plugins/game-kernel` | 43 passed / 1 skipped |
| `plugins/game-runner` | 95 passed / 1 skipped |
| `plugins/game-character` | 107 passed |
| `plugins/game-ui` | 25 passed |
| 合计 | **320 passed / 2 skipped** |

门禁：`check:plugins` 95 manifests；`check:entries` 152 entries；`check:src-artifacts` clean；`check:dead-exports` 无未用导出；`check:docs` 268 篇/26 声明；`check:locales` 87=87；`check:hardcoded-labels` 0；`check:four-states` 全屏四态；游戏包 `check:function-length` 0 命中（所有改动文件 ≤300 行）。

### 21.9 仍需人工确认（如实）

1. **多身份协作的"另一侧"点击**：合同执行者/验收人的接受与结算需要第二个宿主身份（本机一个浏览器会话绑定一个人），因此这两步只有包级测试 + 服务端真机证据，浏览器里只验证到组织者侧（建/资/取消退款）。要完全闭环需再开一个人格会话。
2. **停止按钮的目标列表只在当次面板会话内**（runner 没有"列我的目标"路由）；刷新后看不到进行中的目标，需要用委托行取消。
3. **验收语义强度**：内容检查目前是"文件 + 标题/字段"，还做不到"必须来自真实输入"；世界侧输入文件（notes.md 之类）没有机制化投递。
4. **ORM 唯一索引映射缺陷与其它包的同类写法**未修（21.6 已列）。
5. `packages/orm` 自带测试中 2 个 cordis-adapter 用例在 HEAD 即红，与本轮无关。

## 23. 插件作者经济改造（第十轮，进行中）

> 目标：把「装备经济」整体替换为 [game-economy.md](game-economy.md) 定义的插件作者经济。契约与验收映射见 [plugin-economy.md](plugin-economy.md)。本轮是**进行中的改造**，下面严格区分已落地、已验证、未完成。

### 23.1 保留的能力（未重写）

agent-person 身份与职业、真实 Agent 会话与持久 Goal/Run、租约与围栏、恢复与验收（含内容规则与链接安全）、VC 账本与幂等 journal、outbox 单驱动结算、委托、合同与工作室、浏览器面板与 4 态/双语/门禁体系。旧装备经济的**账本、委托、合同、人物、Run 证据**全部保留。

### 23.2 已落地的领域与数据（Phase A）

| 层 | 落地 |
| --- | --- |
| 领域规则（附加式） | `packages/game-domain` 新增 `plugin-economy.ts`（Tool/Skill/PluginOffer/OfferVersion/LicenseGrant/Policy/权限/兼容/试用上限/`validateOffer`/`baseTools`）、`plugin-plan.ts`（`planFor`：基础工具 ∪ 授权工具、职业步骤 ∪ 技能步骤、验收 ∪ 技能检查、预算加成、顺序无关指纹）、`plugin-upgrade.ts`（SemVer 同 major 免费升级、下架不撤权）。**装备/材料/配方旧导出仍在**，Phase B/C 才删。40 测试。 |
| 数据表 | `game_plugin_observation / offer / version / author_claim / license / order / trial / feedback / test_case / skill`（新），旧 `game_equipment/inventory/market_listings/studio_assets/skills/craft_cooldowns` 保留只读归档。 |
| 作者绑定 | 必须「人物显式声明 + operator 认证」；`package.json` author 文本只作线索；安装者不会自动变作者；无认证作者 → `pending-owner` 不可售。 |
| 自动草稿 | 宿主真实安装事实（Loader entry + 插件导出 capability 声明 + `pluginPackages` 版本）→ `POST /plugins/refresh`（operator）→ 草稿；基础工具包跳过；版本/工具拿不到标 unknown，不编造。 |
| 商店与订单 | `GET /plugins`（仅 public）、`/plugins/:name` 详情、`/plugins/drafts`、`POST /orders`（order 快照 + 买方扣款 + `system:plugins` 作者收入 + license，同一事务；同 requestId 重放不二次扣费/发钱；同版本重复购买返回已有授权）、`/licenses`、`/plugins/:name/upgrade`、`/plugins/:name/delist`（下架不撤权）。 |
| 试用/反馈/测试 | `POST /plugins/:name/trials` → 运行端口（未接 503，不伪造 runId）；trial 受限工作区（`trials/<person>/<trialId>`）、token/分钟上限、工具白名单；`POST /feedback`（默认私有，公开需显式授权；同 run 同人一条）、`ack|resolve|close`（resolve 仅作者且有通过测试案例）、`POST /testcases` 与 `:id/run`（作者专属、真实 Run）、`GET /author/workbench`。 |
| 运行装配 | runner 新增 license 计划与装配：按授权精确版本装入真实 agent 作用域，装后枚举 `tools.schemas()` 验证声明工具，记录 `run.pluginScope`（插件/版本/工具/拒绝），五个稳定失败码；失败逆序清理；Run 完成/失败/停止/卸载释放；试用与测试案例由桥接启动并回写终局；character 面缺失时保持旧路径并打日志。 |
| UI（Phase A） | 新「插件商店」与「作者」页签（商品/版本/权限/测试/政策、试用/购买/升级/我的授权、作者草稿/发布/版本/反馈/测试/下架），删除装备/材料/配方/市场入口；38 测试。 |

### 23.3 真机已验收（Phase A 证据）

- 宿主事实：`plugin-facts-probe.mjs` 对运行中的 3080 读到 **257 个 Loader entry、253 个解析出版本**、24 个 bundle、8 个 preset；单插件版本来自 `ctx.pluginPackages.packageOf`，Remote 不提供；agent 工具只能装配后枚举。**没有用目录扫描冒充安装事实。**
- 安装 → 草稿：#1（安装真实 `@veren/game-demo-tool` 0.1.0 到稳定节点 profile，重启后 smoke 输出 `observed=1`、`pendingOwner=["@veren/game-demo-tool"]`、草稿详情可见）。
- 作者 → 公开：#2（作者会话 claim → operator verify → `status=draft`、author/authorCredit 出现 → 发布 0.1.0 版本（工具/技能/权限/兼容/已知问题/测试证据/升级建议）→ publish（10 VC、20000 tokens、5 分钟）→ `GET /plugins` 公开可见）。截图 `artifacts/game-browser/economy-01-store-public.png`。
- 旧路线：B1 已删除 14 条装备/材料/配方/市场写路由与相关符号（character 137 测试全绿，`legacy-routes-removed.spec` 钉住）。

### 23.4 未完成（本轮之后继续）

1. **买家侧浏览器闭环**（验收 #3-#10）：需要第二个身份会话（已创建 `Plugin Buyer`，artisan）——试用、购买、真实装配、反馈、升级、重启一致性待真机点击。
2. **Phase B2/B3**：市场挂单归还与技能回填、真实库 license 迁移与幂等、starter 收窄为只发 VC（B2 进行中）；旧表移出实体/结算规则 bump/旧路由只读面替换（B3）。
3. **Phase C**：domain/runner/UI 的旧装备概念删除（`equipment/recipes/plan` 旧路径、`durability`、`plan.assets`）；删除后 `check:function-length` 与全仓测试重新基线。
4. **文档**：`docs/economy` 其余章节（architecture/data/api/ui/acceptance）需要从装备经济改成插件经济；本轮只加了契约与本节。
5. **示例插件仍是演示品**：`@veren/game-demo-tool` 只证明"安装→草稿→授权→装配"链路，不提供真实工作能力；正式商品需要作者人物真实开发。

## 24. 插件作者经济：十条验收的真机证据（第十一轮）

> 本节只写**实测**。全部证据在 `artifacts/game-browser/`（JSON、截图、脚本）与 `deepseek\.dsh` 下的真实库；节点为稳定测试节点（`DSH_HOME=deepseek\.dsh`，3080）。作者 A = `agent_b2913013…`（Ada Verify，researcher），买家 B = `agent_bb014800…`（Plugin Buyer，artisan，经宿主正式 RPC `session/create {agentPreset:"artisan"}` 绑定第二身份）；商品 = 真实安装的 `@veren/game-demo-tool`（本仓库真 DSH 插件，0.1.0→0.2.0）。

| # | 验收 | 实测证据 |
| --- | --- | --- |
| 1 | A 安装自己的插件 → 草稿自动出现 | 安装到稳定 profile 后 `plugin-facts-probe` 读到 `entry=include:game-demo-tool / @veren/game-demo-tool 0.1.0 enabled active`；`POST /plugins/refresh`（operator）→ `{observed:1, pendingOwner:["@veren/game-demo-tool"]}`，草稿详情可见（title/summary 来自真实包 manifest） |
| 2 | A 确认价格与试用政策 → 商品公开 | 作者会话 `claims`（证据声明）→ operator `verify` → `status=draft`（author/authorCredit 出现）→ 发布 0.1.0 版本（工具/技能/权限/兼容/已知问题/测试证据/升级建议）→ `publish`（10 VC、试用 300000 tokens/10 分钟）→ `GET /plugins` 公开可见（`economy-01-store-public.png`、`economy-author.json`） |
| 3 | B 在受限环境试用，真实工具被调用并生成反馈 | 试用 `trial_24ef9927…` → run `run_84a2806c…` **completed attempt 1**，证据 `trial-notes.md (1585 bytes)`；`run.pluginScope.installed=[{@veren/game-demo-tool, 0.1.0, tools:[demo_assemble]}]`；notes 记录真实返回 `{"topic":"market","assembled":"v1:market","version":"0.1.0"}`；受限参数 `{tokens:300000, minutes:10, workspace:trials/…, tools:[demo_assemble,edit,glob,grep,read,todo_write,write]}`；试用未发 license/订单/奖励 |
| 4 | B 购买后 A 收到一次收入、B 获得指定版本授权 | `POST /orders` 200：买方钱包 30→20、`system:plugins` 记作者收入 10、license 0.1.0 一条；作者工作台 `salesCount=2, revenueVc=10`（只收一次 10 VC）；重复 requestId 重放返回同一订单不二次扣款，新 requestId 买已拥有版本返回 `reused:true` 不扣费 |
| 5 | B 工作中真实装配插件（不是数据库记录） | 同一 run 的 `run.pluginFacts` `{found:true, version:"0.1.0", moduleLoaded:true, entry.baseUrl:"…/profiles/web/"}` + `run.pluginScope` 记录安装后重枚举的 `demo_assemble`；`diagnostics` operator 路由可复核 `ctx.loader.entries()` 进程内原文 |
| 6 | B 提交失败反馈与可复现测试案例 | 买家对 20000-token 失败的试用 run 提交公开反馈（`public:true`，关联真实 runId）；作者创建测试案例并真实运行：案例 run `run_1bf33fc8…` completed、证据 `testcase-notes.md (2375 bytes)`（文件记录真实工具调用与返回值）；作者 `resolve` 200（依赖该 offer+version 的 pass 案例）；反馈 `resolved`、`feedbackCount=4`、`passingTests=1` |
| 7 | A 修好发新版本，旧购买记录不变 | `demo-tool-version.mjs 0.2.0`（行为与清单同步改+重建）→ profile remove/add → 宿主事实 `0.2.0`；作者发布 0.2.0 版本（问题/修改内容/测试证据/兼容影响/token 成本/升级建议）→ `versionCount=2`、`currentVersion=0.2.0`；订单/授权历史未改写（license 0.1.0 仍在） |
| 8 | B 选择升级，下一 Run 使用新版本 | `POST /plugins/:name/upgrade {version:0.2.0}` → `{paid:false, alreadyOwned:false}`（同 major 免费），licenses 变成 `["0.2.0","0.1.0"]`（旧授权保留）；新试用 `trial_9c28d11f…` → run `run_65d29829…` **completed attempt 1**，`run.pluginScope.installed` 版本 **0.2.0**，`trial-notes.md` 出现 `# Trial: @veren/game-demo-tool@0.2.0` 与 **`v2:`** 结果（只有新构建返回） |
| 9 | 重启后商品/反馈/订单/授权/运行一致 | 杀掉宿主重启后跑 `economy-final-acceptance.mjs`：`GET /plugins` 仍 1 个 public 商品、`currentVersion=0.2.0`、`versionCount=2`、`feedbackCount=4`、`passingTests=1`；licenses `["0.2.0","0.1.0"]`；订单 2 条（10 VC 购买 + 0 VC 升级）；trial 历史 `passed/failed/passed` 保留；`run.pluginScope` 0.2.0 仍在 kernel |
| 10 | 重复安装/订单/通知不重复生成商品/授权/收入 | `refresh` 连续两次：`{observed:1, draftsCreated:0, draftsUpdated:0, pendingOwner:[]}`（商品数 1）；同 requestId 重复下单返回同一订单（不二次扣款）；不同 requestId 买已拥有版本 `reused:true` 不加授权；作者收入仍 10 VC（`salesCount=2` 只含一次付费）；outbox 结算每业务一行（唯一键） |

**测试基线（本轮实测）**：`game-domain` 40、`game-kernel` 44(+1 skip)、`game-runner` 150(+1 skip)、`game-character` 150、`game-ui` 46 → **430 passed / 2 skipped**；`check:src-artifacts` clean（清理了 B1 删除文件留下的陈旧 dist）；游戏包 `check:function-length` 0 命中；`check:dead-exports`/`check:locales` 通过。

### 24.1 验收过程抓到并修掉的真实缺陷（摘要）

1. trial/testcase goal 空 acceptance → 500 `a goal needs acceptance items`（改为确定性 `file:trial-notes.md | contains:# `）。
2. trial 工作区相对路径 → 宿主要求绝对 cwd（`absoluteWorkspace` + 预建目录，事实保留逻辑值）。
3. `installed()` 误判未安装：先缺版本（`pluginPackages` 解析不到 link 安装），再要求 default export（本仓库插件是 `export const apply` 命名空间形态），最后才是 baseUrl/require 解析；现复用同一份 snapshot 事实 + baseUrl `createRequire` + Cordis 三种插件形态。
4. `licensesOf`/`reportTrialOutcome`/`reportTestCaseOutcome`/`failWithDelivery` 脱钩调用丢 `this` → `orderDeps`/`writes` TypeError；改为保留接收者/`bind`。
5. 重试耗尽/停/卸载不回报终局 → trial/testcase 永远 running；runner 全路径 `reportReleased` 去重回报，kernel 重试耗尽写 `passed=false` 投递。
6. 测试案例回调形状不匹配（runner 发 `passed`，character 只读 `status`）→ 案例状态卡 draft；两侧兼容并修复真实库历史行（`repair-testcase-outcomes.mjs`）。
7. 发布新版本不推进 `offer.current_version` → 试用被锁旧版本并因宿主导入新版本失败；`publishVersion` 按 SemVer 推进、启动自愈、真实库已校正（`repair-offer-current-version.mjs`）。
8. deadline 失败不写投递 → 业务不释放；`failAtDeadline` 走 `failWithDelivery` + replay + 去重回报。
9. 商店 UI 刷新卸载详情导致成功提示丢失（ui-contract 修）。
10. 宿主"新会话复用 standard 空白会话"导致预设选择不重绑身份（宿主限制，已记录 RPC 绕过步骤）。

### 24.2 仍未完成（Phase C 与文档）

1. **删除旧概念**：`packages/game-domain` 的 `equipment/recipes/plan(旧)/plugins(旧)/skills(旧)` 导出、character 的旧实体/`catalog`/`content` 旧目录与 `character plan` 旧推导、runner 的装备回退路径、UI 的 `plan.assets/durability` 残留。删除顺序：character/runner/UI 先停用 → domain 再删导出 → 重跑全仓门禁与测试基线。
2. **B3**：旧表移出 `CHARACTER_ENTITIES` 并归档只读、迁移脚本改 raw SQL、`SETTLE_RULE_VERSION` bump、结算去掉库存/容量校验。
3. **文档**：`docs/economy` 的 architecture/data/api/ui/acceptance 等章节仍是装备经济口径，需要按插件经济重写（本节与 `plugin-economy.md` 是新口径）。
4. **宿主限制**：第二身份需 RPC 建会话；新会话预设 UI 复用旧空白会话的问题属 DSH 宿主，不在本插件范围。
5. **示范插件**：`demo_assemble` 只返回版本前缀，正式商品需要作者人物真实开发（这是设计要求的产出方式，不是本轮遗留缺陷）。

## 25. Phase C：装备经济退场与插件经济收口（第十二轮）

### 25.1 领域与运行：装备概念已删除

| 层 | 结果 |
| --- | --- |
| `packages/game-domain` | 删除 `equipment.ts`/`recipes.ts`/`plugins.ts`/`skills.ts`/`plan.ts` 与 `tests/skills.spec.ts`；`CharacterState` 去掉 `equipment/inventory`；`proficiency` 去掉 `SkillGate/canLearn/learnSkill`；`work` 去掉 `canPay`；`TOKENS_PER_FOCUS/PROFESSION_STEPS/baseSteps` 迁入 `plugin-plan.ts`；`grep` domain src 旧概念 **0 命中**；测试 40→27（删 14 条旧规则、加 2 条全量扫描断言），最终导出只剩属性/熟练度/信用/工作 + 插件经济三件套。 |
| `plugins/game-runner` | 删除装备回退：`tool-plugins.ts`、`TOOL_PLUGINS/STEP_TOOLS`、`applyPlanScope`、`run.toolScope` 事实与路由；planner 变 license-only，无接缝/无快照一律 `GAME_PLAN_UNAVAILABLE` fail loud（结构化 reason），trial/testcase deadline 走 `failWithDelivery` + replay + 去重回报；测试 150→123（删装备 spec，加 fail-loud/形态用例）。 |
| `plugins/game-character` | `CharacterView` 无 equipment/inventory/skills；`SETTLE_RULE_VERSION='settle-rules:2'`，结算无容量/库存校验；`/catalog` = `{plugins, baseTools, professions, deprecated 空数组}`；`/plan` = `{personId, tools, skills, licenses}`；六套旧实体移出 `CHARACTER_ENTITIES`（库中保留只读）；`install.ts`/旧 market 实体/材料配方目录删除；迁移与清理脚本改 raw SQL 且缺旧表安全跳过；测试 152。 |
| `plugins/game-ui` | 计划页签只渲染新形状（tools/skills 来源插件/steps/checks/budget/fingerprint/授权），删除 LegacyPlan 与 `PlanAsset.durability`；角色页不再读库存/装备；商店显示当前/历史/已授权版本与"已是最新版本"；作者工作台显示待处理反馈/通过测试/收入、真实 runId；旧路由调用 `grep` 0；测试 48。 |

**测试基线**：domain 27、kernel 44(+1 skip)、runner 123(+1 skip)、character 152、ui 48、auth 5、agent-person 25 → **424 passed / 2 skipped**。
**门禁**：`check:src-artifacts` clean、`check-function-length` 游戏包 0 命中、`check:dead-exports`、`check:docs` 270/26、`check:locales` 87=87、`check:hardcoded-labels` 0、`check:four-states`、`check:plugins` 96 manifests 全通过。

### 25.2 Phase C 后的真机复核

重启后跑 `economy-final-acceptance.mjs` 与 `economy-ui-smoke.mjs`（证据 `artifacts/game-browser/ui-smoke-*.png`、`economy-ui-smoke.json`、`economy-final-acceptance.json`）：

- 商店：1 个 public 商品、`currentVersion=0.2.0`、版本数 2、价格 10 VC；买家"我的授权"显示 0.2.0 与 0.1.0 两行（含工具 demo_assemble）。
- 作者工作台：待处理反馈 4、通过的测试案例 1、收入 10 VC、销售 2；版本表含 0.2.0 的修改内容与测试证据。
- 计划：工具 = 基础工具（edit/glob/grep/job_*/pwsh/read/todo_*/web_*/write）；技能/授权来自插件授权（作者无授权时为空）。
- 角色：无库存/装备/耐久；技能从计划派生（显示来源插件与等级）。
- 幂等：`refresh` 两次 `{observed:1, draftsCreated:0}`；同 requestId 重复下单返回同一订单；已拥有版本再买 `reused:true` 不收费。
- 终局回写：试用/测试案例的成功、失败、deadline 都有终态与（失败时）`passed=false` 投递；不再出现 `running` 悬挂。

### 25.3 真机残留缺陷（已修并复验）

1. **同一插件双授权导致计划技能重复**：买家同时持有 0.1.0/0.2.0 时 `/plan.skills` 原按每个 license 各列一次（角色页显示两行相同技能）。已修：按 `skill.id` 去重保留最高授权版本、`tools` 按名去重、`licenses` 保留全部（购买历史）；character 153 测试通过。重启后 UI 冒烟复验：角色页签只显示一行 `Demo assembly @ @veren/game-demo-tool (L1/L2/L3)`，商店"我的授权"仍显示 0.2.0 与 0.1.0 两行（`ui-smoke-buyer-角色.png`、`ui-smoke-buyer-插件商店.png`）。

### 25.4 仍待完成

1. `docs/economy` 其余章节已按插件经济重写（2026-11-08：architecture/data/api/ui/acceptance 等，旧 `modules/` 已随装备经济删除）；`game-economy.md`/`plugin-economy.md`/`implementation.md` 保持新口径。
2. 宿主"新会话预设复用 standard 空白会话"限制（第二身份需 RPC）——记录为已知限制，不改宿主。
3. 真实库 `license` 迁移 pending 13 行（旧装备 install_ref 全是宿主基础包，无可诚实映射），保持 pending 不发放，需业务裁决是否人工映射。
4. 早期队友提交（`19047ba`、`56bb6b8`）包含本轮改动；盘点临时文件 `entities-exports-before.txt` 已不在工作树（历史可查）。

## 26. 收口：旧装备经济应用删除、文档改写与最终验收（第十三轮）

### 26.1 旧装备经济应用退场

`plugins/economy`、`plugins/economy-app`、`plugins/economy-bundle`、`plugins/economy-ui`、`packages/economy-store` 就是旧 `/apps/economy` 装备经济（market/craft/catalog/inventory 路由与旧表），已整体删除并从稳定节点卸载：

- 仓库删除 **156 个 tracked 文件**（`git rm -r`，含未跟踪 build 产物清理）；`packages/economy-domain` **保留**（`packages/game-domain/src/wallet.ts` 仍 import 其金额/借贷校验词汇）。
- 稳定 profile：`deepseek\.dsh\profiles\web\package.json` 的 `dependencies` 与 `dsh.profile.bundles` 移除 `@veren/economy-bundle`，`node_modules\@veren` 无 economy* 残留；`cordis.patch.yml`/`cordis.yml` 无 economy 行。
- lockfile：`pnpm install --lockfile-only` 删除 215 行、0 新增，仅剩 `@veren/economy-domain` link。
- 真机：`GET /game/api/plugin-facts?package=@veren/economy-app` → `installed={found:false, source:"none"}`，Loader raw 255 条中 economy 命中 0（`artifacts/game-browser/economy-plugin-facts-after-removal.json`）；删除后新 trial `trial_9e3090d9…` 仍 passed、run `run_80a4c373…` completed。
- 门禁：`check:plugins` 92 plugin + 59 workspace manifests（原 96/60）；`check:entries` 148 entries（+1 in-flight dev-only）；`check-src-artifacts` clean。

### 26.2 文档改写

`docs/economy` 下 19 章旧装备经济口径全部重写为插件作者经济（`index/architecture/rules/states/data/api/errors/permissions/acceptance/product/experience/components/ui/glossary/review/usability/usability-trial/world-model/runtime-redesign`，均 ≤300 行、front-matter 保留、lastUpdated 2026-11-08）；删除 12 个旧模块页与 6 张旧装备架构图；`acceptance.md` 以 plugin-economy §9 + 本节 §24 真实证据（`ten-acceptance-final.json`、`economy-*.json`、`ui-smoke-*.png`、真实 runId/order/license id）为准；与代码不符的 9 处（`budgetBonusBp`、旧表清单、缺失路由、反引号、pending 13 行、作者归属、§25 重复条目等）已修正。`check-docs`：262 docs / 26 declarations。

### 26.3 最终基线（第十三轮实测）

| 包 | 测试 |
| --- | --- |
| `packages/game-domain` | 27 |
| `plugins/game-kernel` | 44 (+1 skip) |
| `plugins/game-runner` | 123 (+1 skip) |
| `plugins/game-character` | 153 |
| `plugins/game-ui` | 48 |
| `packages/game-auth` | 5 |
| `plugins/agent-person` | 25 |
| 合计 | **425 passed / 2 skipped** |

门禁：`check:plugins` 92/59、`check:entries` 148、`check:docs` 262/26、`check:locales` 87=87、`check:hardcoded-labels` 0、`check:four-states`、`check:dead-exports`、`check:function-length` 游戏包 0、`check:src-artifacts` clean。

### 26.4 最终十条验收证据

一条机器可读汇总（每次真机验收后由 `scripts/game/collect-ten-acceptance.mjs` 重生成）：`artifacts/game-browser/ten-acceptance-final.json`。最近一次内容：

- 商品 `@veren/game-demo-tool`：public、`current_version=0.2.0`、版本 `0.1.0/0.2.0`、价格 10 VC。
- 买家 `agent_bb014800…`：licenses `0.1.0/0.2.0`；订单 2 条（10 VC 购买 + 0 VC 升级）。
- 最近试用 `trial_9e3090d9…` passed，run `run_80a4c373…` completed，`run.pluginScope.installed=[{packageName:"@veren/game-demo-tool", version:"0.2.0", tools:["demo_assemble"]}]`。
- 反馈：1 条 public/resolved（作者 resolve），另有 4 条 public/open 待作者处理；测试案例 pass/fail 各一条（真实 runId）。
- UI 证据：`ui-smoke-author-*.png`、`ui-smoke-buyer-*.png`、`economy-ui-smoke.json`（无 console error；买家"我的授权"两条、角色技能一行、作者工作台反馈/通过测试/收入）。

### 26.5 已知限制与待办（不阻塞本次验收）

1. 宿主"新会话预设复用 standard 空白会话"导致 DOM 选择预设不重绑身份；第二身份需 RPC `session/create` + `localStorage['dsh.sessions.current']`（写入 `docs/economy/usability*.md` 与 fixture 的 knownHostLimitation）。
2. 旧 `license` 迁移 13 行 pending（宿主基础包无可诚实映射），保持不发放，需业务裁决。
3. `docs/economy/.design-doc/dist` 是文档站旧构建产物（未入库），发布前需重跑文档站构建。
4. 真人可用性阈值（usability/usability-trial）仍未实测，文档已标注待测。
5. 示范插件 `demo_assemble` 只返回版本前缀，是验收用真实插件，不是正式商品。

## 27. 工作室共享插件授权与测试案例路由补口（第十四轮）

### 27.1 工作室共享授权（followup-contracts §6）

- 新表 `game_studio_license`（实体 `entities/studio.ts` 的 `StudioLicenseSchema`，纳入 `CHARACTER_ENTITIES`）：
  `id / studio_id / offer_name / version / source_license_id / granted_by / status(active|revoked) / create_time / update_time`，
  唯一键 `game_studio_license_combo_uq (studio_id, offer_name, version)`；启动迁移 `schema-migration.ts` 对早于共享功能的
  数据库补建表与唯一索引（`STUDIO_LICENSE_TABLE` 进 `table-contract.ts`）。旧 `StudioCapabilitySchema` 已从实体与
  `CHARACTER_ENTITIES` 移除（保留既有库中的 `game_studio_capabilities` 作为只读历史，测试钉住它不再回到同步清单）。
- 命令：`shareStudioLicense / revokeStudioLicense / studioLicensesOf`（`src/studio-licenses.ts`），
  `leaveStudio / removeStudioMember`（`src/studio-membership.ts`）；共享/撤销/离开都经 `AtomicWriter.run` 写 journal，
  同一 requestId 重放返回首次结果，`manager.delete/update` 的 affected 让并发重复请求不产生第二行。
- 路由（`src/routes.ts`）：`GET /studios/:id/licenses`（成员/operator）、`POST /studios/:id/licenses`
  body `{offer, version, requestId}`、`POST /studios/:id/licenses/:grantId/revoke`、`POST /studios/:id/leave`、
  `POST /studios/:id/members/:personId/remove`。共享要求 actor 拥有该精确个人授权且是工作室成员/所有者；已撤销组合
  重新共享返回 `GAME_CONFLICT`（提示需要新版本），撤销只改 `status` 且历史保留。
- 生效：`plugin-orders.licensesOf` 在个人授权之后追加 `sharedGrantsFor` 算出的当前所属工作室 active 共享（带
  `sharedFrom:{studioId,grantId,sourceLicenseId}`，个人已拥有的同一组合不重复），并对已隔离商品跳过；离开/撤销后
  下一次 `licensesOf` 不再包含，因不写任何运行事实，历史 `run.pluginScope` 不变。

### 27.2 测试案例创建路由补口

`routes-plugin.ts` 的 `testCaseInputOf` 之前没有转发 body 的 `assertions`，导致经 HTTP 创建的案例永远丢失可执行断言。
现补 `assertions: record['assertions']`：数组与 JSON 字符串两种形态都进 `createTestCase`，可机器校验的断言列表落
`assertions_json` 且 `manual=0`；不带断言仍是 `needs-review`/`manual=1`。

### 27.3 本轮证据（2026-11-09 实测）

- 新增测试 `tests/studio-licenses.spec.ts`（11 条：共享幂等/非所有者拒绝/撤销后不再包含/离开后不再包含/历史快照不变/
  重复请求不重复行/两条独立连接竞争同组合只一行/5 条路由存在/启动迁移补表）与 `tests/testcase-route.spec.ts`（3 条：
  数组断言、JSON 字符串断言、无断言人工案例）；`table-contract.spec.ts` 增加 licence 表/唯一索引断言与
  `game_studio_capabilities` 退役断言。
- 命令：`pnpm --dir plugins/game-character test`（见任务回报的实际数字）、`typecheck`、`build` 全绿；
  `node scripts/check-function-length.mjs` 游戏包 0 命中；`node scripts/check-src-artifacts.mjs` clean。
- 待真机（发布后由 Lead 执行）：成员 A 购 0.1.0 → 共享给工作室 → 成员 B 的运行 `run.pluginScope` 含该包；owner
  撤销 → B 新运行不含且历史 run 事实不变；B `POST /studios/:id/leave` → 新运行也不再含；重复 POST 同 requestId 只有
  一条 `game_studio_license` 行。

## 28. 后续收尾：快照装配、反馈归属、断言、席位与共享授权（第十五轮）

> 本轮把"买到的确切版本"从数据库声明变成**可重建的字节**：发布即抓快照，运行只从快照 `entryLocator` import；
> 反馈必须绑定报告者自己的真实 run；测试案例用可执行断言判定；试用席位按 runId 隔离；工作室可共享授权。
> 契约依据 `followup-contracts.md`，实现与证据以本节为准。

### 28.1 版本快照与快照装配

| 层 | 落地 |
| --- | --- |
| domain | `packages/game-domain/src/plugin-snapshot.ts`：`PackageFileFact {path, sha256, bytes}`、`PackageSnapshot {offerName, version, contentHash, entryLocator, rootDir, files, dependencies, capturedAt}`、`contentHashOf`（对排序后的 `path\0sha256\n` 求 sha256）、`snapshotMatches` |
| character 表 | `game_plugin_snapshot`（`entities/plugin-snapshot.ts`）：`offer_name + version` 复合主键、`content_hash`、`entry_locator`、`root_dir`、`files_json`、`deps_json`、`captured_by`、`create_time`；启动迁移补建 `game_plugin_snapshot_version_uq` 与 `game_plugin_snapshot_immutable` 触发器（`BEFORE UPDATE` 直接 `RAISE(ABORT)`），没有代码路径更新行 |
| 抓取 | 从宿主 profile 的自身模块解析定位包（`createRequire(<profile>/package.json)`，`exports` 限制时回退包目录），校验 manifest 的 name/version 与请求一致；文件集 = `package.json` + `dist/**` + `lib/**`；逐文件 sha256 后拷到 `<snapshotDir>/<offer>/<version>/`（`snapshotDir` 默认 `<数据库目录>/plugin-snapshots`）；拷贝中源变化 → `GAME_SNAPSHOT_UNAVAILABLE`；同版本已存且哈希一致幂等返回，哈希不一致 → `GAME_SNAPSHOT_CONFLICT` |
| 模块根 | 快照副本的 `<rootDir>/node_modules` 是一条加载基础设施链接，指向宿主 profile 的 `node_modules`（link 安装的包依赖在 profile 外时退化为镜像目录并按名链上）；它**不在**被哈希的文件集内，内容身份仍只覆盖已发布包字节 |
| 发布 | `publishVersion` 在写版本行之前 `ensureSnapshot`；抓取失败即发布失败（不产生"已售但不可运行"的版本） |
| 运行装配 | `requireInstalled` 先要快照：校验每个文件哈希与声明的 `metadata.version`，再从 `entryLocator`（绝对文件路径 → file URL）import，**禁止对已授权包用裸说明符**；成功记 `run.pluginSnapshot {packageName, version, contentHash, entryLocator, verified:true}` 并写 `run.pluginFacts`；快照缺失且宿主当前版本 ≠ 授权版本 → `PLUGIN_VERSION_UNAVAILABLE`（details 带 `upgradeAvailable:'true'`）；哈希/模块版本不符 → `PLUGIN_VERSION_MISMATCH`；同内容冲突 → `PLUGIN_VERSION_CONFLICT` |
| 旧版本 | 旧库中 0.1.0/0.2.0 没有快照，按契约返回 `PLUGIN_VERSION_UNAVAILABLE` 并给升级提示；0.3.0 起有快照（证据见下） |

失败码闭集（`license-codes.ts`）：`PLUGIN_NOT_INSTALLED`、`PLUGIN_NOT_LICENSED`、`PLUGIN_VERSION_INCOMPATIBLE`、
`PLUGIN_VERSION_UNAVAILABLE`、`PLUGIN_VERSION_MISMATCH`、`PLUGIN_VERSION_CONFLICT`、`PLUGIN_PERMISSION_DENIED`、
`PLUGIN_TOOL_NOT_REGISTERED`。

真机证据（`artifacts/game-browser/old-license-run-0.3.0.json`）：运行 `run_222844d5-757d-49d1-ad35-a194f4530cb9`
（quest-artisan-order）虽因 token 预算耗尽 `failed`，但 `run.pluginSnapshot` 记录 0.3.0 的
`contentHash=286c27a2…f741a341a` 与快照内 `entryLocator`，`run.pluginScope.installed` 为该确切版本，
`matchesExpected=true`；事实序列含 `run.pluginSnapshot` 与 `run.pluginScope`。

### 28.2 反馈归属

- 端口：`plugins/game-character/src/run-facts.ts` 的 `RunFactPort { run, goalCreatedBy, lastFact }`，部署用可选
  `ctx.gameKernel` 适配；未接线时反馈上报 503 `GAME_TRIAL_UNAVAILABLE`（fail loud，不跳过归属证明）。
- 事务内校验（`plugin-feedback-ownership.ts`）：run 必须存在（否则 `GAME_NOT_FOUND`）；`goalCreatedBy(run.goalId)`
  必须等于 reporter（否则 `GAME_NOT_OWNER`）；`run.pluginRun` 存在时其 `personId/offerName/version` 必须与反馈一致；
  否则 `run.pluginScope.installed[]` 必须含 `{packageName, version}`；不一致 → `GAME_INVALID_INPUT` 并带
  `{runId, expected, actual}`。`game_feedback_run_uq (offer_name, version, reporter, run_id)` 防同一 run 重复上报。
- 可见性：`GET /feedback/:id` 仅 reporter、该商品已认证作者、operator；其他人 403 `GAME_NOT_OWNER`。
  `POST /feedback/:id/share` 仅 reporter，幂等（第二次返回已公开行且 `shared_at` 不变）。
  公开列表 `GET /feedback?offer=<包名>` 使用不含 `runId/trialId/工作区/日志` 的公开形状；正文与标题由报告者公开授权。
- 证据（`feedback-ownership.json`）：反馈 `feedback_a32202b6…`（@veren/game-demo-tool@0.2.0，run
  `run_80a4c373…`）本人上报成功；伪造 run → `GAME_NOT_FOUND`；错误版本 → `GAME_INVALID_INPUT`（expected/actual 齐全）；
  伪造他人 run 被拒（`foreignRun`）；私读 buyer/author/operator 均 200；share 两次 200 且行转 `visibility=public`；
  公开行不含 `runId`。

### 28.3 案例-反馈绑定

- 列：`game_test_case.feedback_id` 保留，新增 `assertions_json`、`manual` 与 `game_feedback.fixed_version`。
- 部分唯一索引：`game_test_case_feedback_version_uq (feedback_id, version) WHERE feedback_id <> ''`——一个反馈的一个版本
  只由一个案例证明；空 feedback id 的作者回归案例不参与。
- `resolve` 只认**本反馈绑定**的通过案例：`feedback_id = 该反馈`、`status='pass'`、同 `offer_name`、且案例版本
  `>= 反馈版本`（SemVer），取最高版本写入 `fixed_version`；找不到 → `GAME_CONFLICT`（details `{feedbackId, neededVersion}`）。
- `close` 只写 `closed`/resolution，绝不写 `resolved`、不写 `fixed_version`；新版本修复 = 新案例（同 `feedback_id`、新
  `version`），旧案例结论不可变。
- 证据（`feedback-case-resolve.json`）：案例 `testcase_da338ce1…` 为 pass 且 `feedback_id` 绑定
  `feedback_9b4d43ea…`（0.3.0），resolve 后 `fixedVersion=0.3.0`；另一条无绑定案例的反馈（0.2.0）resolve 返回
  `GAME_CONFLICT` + `neededVersion=0.2.0`。

### 28.4 可执行测试断言

- domain：`parseAssertions`（三种 kind；`expect` 至少含 `contains/equals/regex` 之一，非法正则/未知 kind 直接拒绝）、
  `assertionsAreMachineCheckable`、`evaluateExpect`；空数组合法但不可运行。
- 创建：完全不提供 `assertions` → `status='needs-review'`、`manual=1`；提供但非法/空列表 → `GAME_INVALID_INPUT`；
  合法 → `draft`/`manual=0`。`needs-review` 案例**不可启动运行**（`GAME_RULE_REFUSED`）、**不可用于 resolve**。
- 执行（`plugins/game-runner/src/economy-assertions.ts`）：在运行自己的 agent 作用域内、会话终局后、license 作用域卸载前
  执行；`tool-result` 经 `ctx.tools.execute` 真实调用工具并比较结果文本；`file` 在受限工作区内读取（`resolveInside`，
  可判 `absent`）；`host-fact` 读 `kernel.lastFact(runId, fact)[field]`。每条断言写一行证据；任一失败即案例失败；
  作用域已释放 → 失败（绝不静默通过）。
- 判定：运行 `completed` 且笔记验收通过且**全部断言通过** → `pass`；任一失败 → `fail`；无断言 → `needs-review`。
- 证据：`trial-assertion-flow.json`——案例 `testcase_dbebdcb4…` 带 `tool-result`（`demo_assemble` 结果含 `v4:`）与
  `file`（`testcase-notes.md` 含 `#`）两条断言，run `run_579287a3…` completed，结果 `pass`，`actual.evidence` 逐条记录
  `assertion[1] … pass` / `assertion[2] … pass`；`testcase-assertion-negative.json`——故意错误期望 `v9:` 得到
  `fail`（`assertion[1] tool-result … fail`），人工案例 `needs-review` 且启动运行返回 `GAME_RULE_REFUSED`。

### 28.5 试用席位（按 runId）

- `SeatRegistry`（`economy-seats.ts`）按 **runId** 存席位，人物索引只用于兼容旧"按人"调用；终局只释放到达终局的那个 run，
  同人可同时持有不同版本/工作区的两个试用。
- 席位落盘：goal metadata 的 `pluginSeat` = `seatFactOf(seat, workspace)`（kind/runKey/person/offer/version/limits/license/
  workspace/root）；启动恢复从非终局 run 的 `run.pluginRun` 事实用 `seatFromFact` 重建，残缺事实不恢复（运行大声失败）；
  `host-worker` 读 `goal.metadata['pluginSeat']` 并优先用 `snapshotOfRun(runId, personId, pin)`，其次个人授权。
- 证据（`concurrent-trials.json`）：同一买家并发两个试用——`trial_09363bf3…`（0.3.0，run `run_b410730b…`）与
  `trial_84a0a01e…`（0.4.0，run `run_13bbd8ca…`），两条 run 各自 completed/passed，工作区与 runId 互不串号；
  两条 `run.pluginSnapshot` 分别为 **0.3.0**（`contentHash=286c27a2…`）与 **0.4.0**（`ea5e37d8…`），各自 `verified=true`，
  与各自 goal metadata 的 `pluginSeat` 一致（早先一次运行因适配器丢 pin 曾串版本，已定位修复并以此轮为最终证据）。
  `buyer-pinned-trial-old.json`（0.3.0，trial `trial_0dea1183…`，notes 前缀 `v3:`）与
  `buyer-pinned-trial-new.json`（0.4.0，trial `trial_14135c55…`，前缀 `v4:`）证明显式版本试用的真实输出。

### 28.6 工作室共享授权

- 表：`game_studio_license`（`studio.ts` 的 `StudioLicenseSchema`：id、studio_id、offer_name、version、
  source_license_id、granted_by、status(active/revoked)、时间），唯一 `game_studio_license_combo_uq (studio_id,
  offer_name, version)`；启动迁移为旧库补表与唯一索引；旧 `game_studio_capabilities` 已移出实体清单（只读历史）。
- 路由：`GET /studios/:id/licenses`（成员）、`POST /studios/:id/licenses`（`{offer, version}`）、
  `POST /studios/:id/licenses/:grantId/revoke`、`POST /studios/:id/leave`、`POST /studios/:id/members/:personId/remove`。
- 规则：共享者必须拥有该**确切版本**的个人授权且是工作室成员/所有者；同组合重复共享幂等返回同一行；已 revoked 的组合
  重新共享 → `GAME_CONFLICT`（需新版本）；撤销只改 status 且历史保留；撤销者只能是 `granted_by` 或工作室所有者。
- 生效：`licensesOf` 在个人授权后追加上"当前所属工作室的 active 共享"，带 `sharedFrom:{studioId, grantId,
  sourceLicenseId}`，同一组合不重复；离开/撤销后下一次运行不再包含，历史 `run.pluginScope` 不变；共享/撤销/离开都走
  journal（业务键幂等）与 `game_studio_license` 行，审计可查。
- 证据（`studio-sharing.json`）：工作室 `studio_8a93735a…`；共享 `@veren/game-demo-tool@0.2.0` 得
  `studio-license_c2a2cd24…`（active），重复共享返回同一 id；成员授权列表含 `sharedFrom`；撤销后
  `status=revoked` 且成员列表为空；`POST /studios/:id/leave` 后成员授权为空；所有者个人授权（0.1.0/0.2.0/0.3.0）不受影响。

### 28.7 唯一索引修复（真 UNIQUE）

- 实体改为 `uniques` 声明：`game_order_business_uq (business_key)`、`game_license_version_uq (person_id,
  offer_name, version)`、`game_feedback_run_uq (offer_name, version, reporter, run_id)`；启动迁移
  （`schema-migration.ts`）把"存在但无 UNIQUE"的声明索引先查重复：无重复 → DROP 重建为 UNIQUE，有重复 →
  `GAME_SCHEMA_REPAIR` 带重复键样本 fail loud；新库直接建 UNIQUE。
- 真实库 DDL 证据：`artifacts/game-browser/plugin-unique-indexes.json`（三索引 `CREATE UNIQUE INDEX`，其余唯一索引/触发器完好）。
- 一次性真实库修复：`node scripts/game/repair-plugin-unique-indexes.mjs --db deepseek/.dsh/game-character.sqlite`
  （默认自动备份；`--dry-run` 只打印；输出修复前后 `sqlite_master` 的 PLAIN/UNIQUE 状态，并核对
  `game_test_case_feedback_version_uq`、`game_plugin_snapshot_version_uq`、`game_plugin_snapshot_immutable` 完好）。
- 用例：`plugins/game-character/tests/plugin-unique-indexes.spec.ts`、`tests/unique-indexes.spec.ts`（DDL 含 UNIQUE、
  旧普通索引重建、重复行拒绝修复、两连接同键恰好一行）。

### 28.8 本轮真机证据清单

| 主题 | 证据文件（`artifacts/game-browser/`） | 关键真实 id |
| --- | --- | --- |
| 旧授权跑快照版本 | `old-license-run-0.3.0.json` | run `run_222844d5…`；0.3.0 contentHash `286c27a2…` |
| 试用 0.3.0 / 0.4.0 | `buyer-pinned-trial-old.json`、`buyer-pinned-trial-new.json` | `trial_0dea1183…`（v3）、`trial_14135c55…`（v4） |
| 并发试用不串号 | `concurrent-trials.json`、`followup-acceptance.json` | `trial_09363bf3…`/`run_b410730b…`（0.3.0 快照）、`trial_84a0a01e…`/`run_13bbd8ca…`（0.4.0 快照） |
| 断言真实通过/失败 | `trial-assertion-flow.json`、`testcase-assertion-negative.json` | `testcase_dbebdcb4…` pass、`testcase_bf1c5b8b…` fail、`testcase_de0998ee…` needs-review |
| 反馈归属与公开 | `feedback-ownership.json` | `feedback_a32202b6…`、run `run_80a4c373…` |
| 案例-反馈绑定 | `feedback-case-resolve.json` | `feedback_9b4d43ea…`、`testcase_da338ce1…`、run `run_6aec4ad8…` |
| 工作室共享 | `studio-sharing.json` | studio `studio_8a93735a…`、grant `studio-license_c2a2cd24…` |
| UI key 审计 | `ui-key-audit.json`、`key-audit-01..04-*.png` | 无 duplicate key 警告；多版本授权 0.2.0/0.1.0 |

### 28.9 已知限制与未完成

1. 试用版本选择目前只到 API 级（`POST /plugins/:name/trials` 的 `version` 字段）；面板尚未加版本选择器。
2. 旧库 0.1.0/0.2.0 没有快照，按契约返回 `PLUGIN_VERSION_UNAVAILABLE` 并提示升级；0.3.0 起才具备可重建字节。
3. 事务队列只覆盖 kernel 自己的单数据源（`installTransactionGuard` 按 data source 安装）；character 的独立库不在同一队列。
4. 最终测试基线（2026-11-09 实测）：game-domain 49、game-kernel 48(+1 skip)、game-runner 150(+1 skip)、game-character 208、game-ui 50、game-auth 5、agent-person 28、game-demo-tool 5 → **543 passed / 2 skipped**；门禁 `check:plugins` 92/59、`check:entries` 148、`check:docs` 262/26、`check:locales` 87=87、`check:hardcoded-labels` 0、`check:four-states`、`check:dead-exports`、`check:function-length` 游戏包 0、`check:src-artifacts` clean。可复跑用例：`plugins/game-character/tests/{plugin-snapshot,plugin-feedback,plugin-unique-indexes,studio-licenses,testcase-route,unique-indexes}.spec.ts`、`plugins/game-runner/tests/{snapshot-assembly,assembly-run-snapshot,assertions,seats,license-scope}.spec.ts`、`plugins/game-kernel/tests/{transactions,snapshot-links}.spec.ts`。
5. `ui-key-audit.json` 的 console 仍有一条与本轮无关的启动告警（`@veren/baidu-pan-ui` client API 冲突），不是 React duplicate key。
6. 真人可用性阈值仍未实测（见 `usability.md` / `usability-trial.md`）。
