# @veren/economy

智能体经济系统：带托管的任务、道具与技能授权、生活职业生产、用户预算与模型 token 计量，全部建在一本账上。

## 什么时候用它

当 DSH 部署需要人与智能体之间真实的经济循环时使用：发布者在公开工作前先托管奖励、接取者只从托管领取一次、买方通过授权购买固定版本的道具与技能、作者支付不可退的审核费才能发布、用户为智能体的 VC 与模型 token 消费设上限。它通过 `@veren/orm` 把表建在宿主的 `ctx.verenOrm` 数据源上，并暴露一个 Cordis 服务 `ctx.economy`。

**跳过它**：当你只需要词汇（`@veren/economy-domain`）或表形状（`@veren/economy-store`），或部署里根本没有经济系统。

## 它做什么

| 模块 | 职责 |
| --- | --- |
| `ledger.ts` | 唯一移动 VC 的代码：平衡分录、唯一业务键、发行是唯一显式例外 |
| `holds.ts` | 托管：冻结、支付、释放、带平台手续费的转账 |
| `quests.ts` | 发布带资金的工作、接取、交付、取消；恢复资助与公开之间的崩溃 |
| `settlement.ts` | 每任务唯一终局结算：支付、退款或争议，并拒绝利益冲突 |
| `market.ts` | 冻结价格/版本/手续费的报价、购买、半完成授权恢复、退款 |
| `rights.ts` | 不可变版本授权、幂等消耗、撤销 |
| `craft.ts` | 生活职业生产：草稿 → 资助 → 测试 → 审核 → 发布/拒绝 |
| `catalog.ts` | 发现，以及排除关联交易的价格参考 |
| `mount.ts` | 把授权变成会话能力，每个拒绝都返回稳定码 |
| `policy.ts` | 版本化参数、token 预算、聚合健康 |
| `patron.ts` | 用户预算、批准、模型用量 |
| `social.ts` | 只有对方接受且显式应用后才移动资金的协商 |
| `evolution.ts` | 生态位、不可变候选、有上限试验、复用排序、基线晋升 |
| `connector.ts` | 受范围检查的外部访问：默认只读，其余需人工批准 |

## 它强制执行的规范

- **一次变动一个业务键。** 重试读取首次结果，绝不写入第二个副作用。
- **分录必须平衡。** 资金在桶与账户之间移动；发行以自己的种类记账。
- **每任务唯一终局结算。** `economy_settlements` 的唯一任务 id 让重复通知无法支付两次。
- **买到不等于能用。** 授权点名固定版本；装配检查版本仍在售、授权有效、技能的道具依赖已持有。
- **被拒的生产保留草稿。** 只花掉审核费，因为审核资源已经消耗。
- **聊天承诺不动钱。** 提议记录在版本上；接受与显式应用才写入新版本。
- **token 不是 VC。** 模型用量保留四个桶与 `unreported` 标记，绝不编造汇率。
- **写操作串行化。** 一条 FIFO 事务链让并发决策观察到已提交结果，而不是交错执行。

## 配置

| 键 | 默认 | 含义 |
| --- | --- | --- |
| `starterBudget` | `1000` | 每个控制主体一次性 VC 预算 |
| `marketFeeBps` | `200` | 购买平台费率（基点，向上取整） |
| `craftReviewFee` | `20` | 每张生产单不可退的审核费 |
| `autoSync` | `true` | 激活时运行 ORM schema 差集 |
| `requireEntities` | `true` | 共享数据源缺经济实体、且未配置自有数据库时拒绝激活 |
| `databaseFile` | `economy.sqlite` | 共享 `verenOrm` 数据源没有经济实体时，服务自己打开的 SQLite 文件（有 `DSH_HOME` 时按它解析）；空串表示禁止自开 |
| `operatorView` | `true` | 挂载只读且留审计的创始人视图（`GET /economy/api/operator`）；它永远不能移动资金，共享部署应在宿主层关闭 |

共享数据源已经带 `ECONOMY_ENTITIES` 时一律共用。profile 的 ORM 行是 YAML，只能声明驱动选项、不能声明实体对象，
因此 profile 安装回落到服务自己的 SQLite 文件——同样的表，由本插件拥有那一条连接。

## 接线

```ts
import { DataSource } from '@veren/orm'
import * as ormPlugin from '@veren/orm/cordis'
import { ECONOMY_ENTITIES } from '@veren/economy-store'
import EconomyPlugin from '@veren/economy'

const dataSource = new DataSource({ type: 'sqlite', filename: 'site.db', entities: [...ECONOMY_ENTITIES] })
ctx.plugin(ormPlugin, { dataSource, autoInitialize: true })
ctx.plugin(EconomyPlugin, { marketFeeBps: 200 })

const balance = await ctx.economy.ledger.balance({ accountId })
```

数据源必须用 `ECONOMY_ENTITIES`（加上宿主自己的表）构造；否则服务拒绝激活——否则缺表会在很久之后表现为一次失败的资金变动。

## 开发

```bash
pnpm --filter @veren/economy test
pnpm --filter @veren/economy typecheck
pnpm --filter @veren/economy build
```

测试套件启动真实 SQLite 数据源与真实服务——没有任何 mock——并覆盖 `docs/economy/acceptance.cn.md` 的验收账本。
