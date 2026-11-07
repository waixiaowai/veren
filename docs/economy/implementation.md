---
title: 实施说明与验收证据
description: 已落地的三个包、激活方式、不变量与每条验收准则对应的可执行用例。
sidebar:
  order: 27
  label: 实施与证据
draft: false
lastUpdated: 2026-11-06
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
