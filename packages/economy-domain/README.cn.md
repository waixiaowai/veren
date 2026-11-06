# @veren/economy-domain

生态的纯词汇与规则：不依赖 Cordis、不依赖存储、不依赖时钟。

## 什么时候用它

当你在实现某一个经济模块（ledger、quest、settlement、market、rights、craft、catalog、mount、policy、patron、social）并需要共用词汇时依赖本包：品牌化标识、稳定错误表、四张状态机、整数 VC 算术与账本不变量。这里的每条规则都是纯函数，因此不需要数据库、宿主或时钟即可单测。

**跳过它**：当你整体消费经济系统时，依赖 `@veren/economy`——它再导出宿主需要的那一部分，并隐藏「哪个类型属于哪个模块」。

## 它包含什么

| 模块 | 内容 |
| --- | --- |
| `ids.ts` | 品牌化标识（`AccountId`、`QuestId`、`OrderId`、`LicenseId` …）与闭集：资产种类、冻结目的、预算周期 |
| `amount.ts` | 整数 VC 算术：合法性、向上取整的基点手续费、精确费用、拒绝溢出 |
| `errors.ts` | `errors.md` 的完整错误表、`EconomyError`、码反查与可重试性 |
| `states.ts` | 任务、订单、生产单、授权四张转移表，及终态/可编辑谓词 |
| `ledger.ts` | 五种余额操作、余额断言、交易平衡与供应守恒 |
| `access.ts` | 执行者/控制主体谓词：编辑、取消、交付、审核冲突、授权可用性、额度判定 |
| `usage.ts` | 模型 token 四桶、保留「未报告」的聚合、预算检查 |

## 它强制执行的规范

- **码是字符串，文案不是接口。** 客户端按 `error.code` 分支；`error.message` 是本地化文案，永不参与解析。
- **闭集不会漂移。** 每个枚举都是 `as const` 元组，成员类型由它派生。
- **终态就是终态。** 转移表里缺失的边即非法转移，返回 `ECON_STATE_CONFLICT`。
- **不碰 Cordis、存储与时钟。** 正是这份缺席让规则可以单独测试。

## 开发

```bash
pnpm --filter @veren/economy-domain test
pnpm --filter @veren/economy-domain typecheck
pnpm --filter @veren/economy-domain build
```

源码 JSDoc 一律双语（中/英），包括模块头与每个导出符号。
