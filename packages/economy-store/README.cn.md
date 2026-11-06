# @veren/economy-store

经济的持久化层：设计点名的每张表，只在这里声明一次，作为 `@veren/orm` 实体。

## 什么时候用它

当一个经济模块（或宿主插件）需要表形状与让规则落地的幂等唯一约束时依赖本包：账户与其平衡账本、任务与其唯一结算、目录与不可变版本、订单与授权、生产单、用户预算、模型用量与已发布参数。它把实体交给调用方已经拥有的 `DataSource`——通常是注册为 `ctx.verenOrm` 的那一个——因此经济系统从不另开连接。

**跳过它**：当你整体消费经济系统时，依赖 `@veren/economy`——它拥有服务，并再导出宿主需要的实体。

## 它包含什么

| 文件 | 表 |
| --- | --- |
| `accounts.ts` | `economy_accounts`、`economy_transactions`、`economy_entries`、`economy_holds` |
| `quests.ts` | `economy_quests`、`economy_deliveries`、`economy_settlements` |
| `market.ts` | `economy_listings`、`economy_versions`、`economy_orders`、`economy_licenses`、`economy_consumptions` |
| `craft.ts` | `economy_crafts`、`economy_reputation`、`economy_negotiations` |
| `patron.ts` | `economy_allowances`、`economy_approvals`、`economy_usage`、`economy_parameters` |
| `columns.ts` | 共用列助手：code/text/JSON 列表、毫秒时间列、数值 `bigint` 读回 |

## 它强制执行的规范

- **每个业务键一行。** 交易、任务、订单、生产单、批准与消费的唯一约束，正是把重试变成同一结果而不是第二次副作用的来源。
- **每个任务唯一终局结算。** `economy_settlements.quest_id` 上的唯一约束让重复通知无处可写。
- **版本不可变。** 没有任何接口更新版本行；修复发布新版本，已售版本原样保留。
- **这里没有身份表。** 人员属于 `@veren/agent-person`，凭据属于 `@veren/auth-core`；本包只存它们的 id。
- **数字就是数字。** 持久化 `bigint` 列经转换器读回，VC 算术永不在字符串上跑。

## 开发

```bash
pnpm --filter @veren/economy-store test
pnpm --filter @veren/economy-store typecheck
pnpm --filter @veren/economy-store build
```

源码 JSDoc 一律双语（中/英）。
