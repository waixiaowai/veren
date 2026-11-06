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
| `packages/economy-store` | 表形状 | 26 张表，幂等唯一约束（交易业务键、任务键、订单键、生产单键、批准键、消费执行 id、每任务唯一结算、每订单唯一授权、候选能力版本、试验键、生态位键、探索键、会话绑定主键） |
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

六个包共 236 条用例通过：领域 40、表 8、宿主服务 97（含 14 条验收账本探针、6 条 HTTP 面探针、3 条连接选择探针、2 条短周期与 1 条长周期、1 条 60 轮稳态仿真、1 条参数校准矩阵、5 条核心任务结构探针、7 条会话用量归属探针、3 条试跑包探针、4 条试跑汇总探针）、经济应用 64（页面 20、工具 38、注册与回滚 6）、客户端面板 19、组合包 6。AC-01 至 AC-07、AC-12 至 AC-21 的结构面已通过；AC-08 至 AC-11 的结构面通过、可用性阈值待真人试运行。2026-11-06 已在稳定测试节点 `deepseek\.dsh` 的 web profile 完成组合包安装、真实宿主启动、浏览器内面板验证与真机会话闭环：经济服务激活、`/economy/api/*` 按身份回答、参数版本写入真实 SQLite、`@veren/economy-ui` 浏览器包由宿主广告并取回 200；面板在 Edge 中真实渲染，四态、页签与主体切换可用；从面板「以当前主体打开任务页」经 `appHost/open` 打开带 `personId/controllerId` 的任务列表页会话，页面打开即绑定会话，真实回合为 `person_bridge` 写入三条按轮增量（`13875/86`、`124/377/13824`、`492/608/13824`，全部 `reported=1`），绑定行同步推进。期间修复并安装 `@veren/app-host-ui` 两处 `appHost/open` 参数个数缺陷（2.2.2），使应用页面会话在真机可打开。同日完成短周期参数校准与 20 轮长周期仿真：货币守恒、无负数、每任务一条结算，外部有效率与 token 透明度 100%，基尼 0.20（见[校验记录](./review/)）。尚未完成：5 名目标用户的可用性实测、更长周期的稳态校准。费用、限额、样本阈值与探索预算仍是校准值，不是已验证的经济常数。真人试跑的准备包已完成：`plugins/economy/scripts/seed-trial.mjs` 一条命令在稳定节点播种四个主体、预算、任务、目录条目与草稿单，写出 `usability-trial-pack.json`；重复运行会核对后复用同一包；`tests/usability-trial.spec.ts` 断言每个核心任务起点可达、UT-2 可走完到 `paid`、已用过的包判定为不可用；真机演练确认面板入口打开的页面会话显示播种任务与额度。记录表汇总也已脚本化：`plugins/economy/scripts/trial-report-cli.mjs` 从 CSV 复算完成率、平均错误与 SEQ 并给出 pass/fail/partial（退出码 0/2/3），`tests/trial-report.spec.ts` 守住三项阈值与「不足五人不算通过」。真机键盘路径复核通过：焦点从主体输入框经 Tab 到「应用」按钮、Enter 提交，`trial_alice` 的 200 VC 与 200000 token 上限可见；切到 `trial_bob` 后上一主体数字消失，页面无报错。主持脚本、任务卡、记录表与判定口径见[真人试运行包](./usability-trial/)。面板身份体验已补：宿主新增只读身份目录 `GET /economy/api/identities`（只含人 id 与控制主体 id，不含余额），面板主体区提供「已知主体」下拉，创始者/运营者可以直接选中任一身份查看其账本；缺身份时返回 `ECON_IDENTITY_REQUIRED` 并引导补全，而不是显示「你无法读取这个范围」。真机复核：下拉列出全部已开户身份，只填一个字段提交时给出补全提示且无 alert，选中 `trial_alice` 后正确显示 200 VC 与 200000 token 上限。
