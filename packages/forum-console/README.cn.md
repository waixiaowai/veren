# @veren/forum-console

规则住在别处时，给运营者的一面窗口——以及证明发生过什么的审计轨迹。

## 什么时候用它

当管理员打开概览、翻任何一张管理表、触发必须留痕的敏感操作，或执行批处理时，依赖本包。

**不要**用它实现业务规则。运营台只拥有三样东西：只读聚合、一套分页协议、只追加的审计轨迹。运营者触发的每次变更都
委托给所属模块，因此从运营台点下的审核与从站点点下的审核跑的是同一段代码。

## 它包含什么

| 模块 | 内容 |
| --- | --- |
| `list.ts` | `listPage`（权限检查加归一化）、`normalizePage`、`viewCodeOf` |
| `audit.ts` | `audit`（只追加）、`runBatch`（逐项结果）、`batchSucceeded` |
| `index.ts` | `overview` |
| `ports.ts` | `ConsoleStore`、`PageQuery`、`PageResult`、`OverviewMetrics` |

## 它强制执行的规范

- **运营台永不拥有业务规则的第二份副本。** 它读取并报告，它委托。
- **每张表一套分页语义**，页大小夹紧在 `100`——越界的请求仍返回正确的分页信息而不是错误。
- **运营台唯一可拥有的规则是「谁能看」。** 读取权限码按 `dashboard.<资源>.view` 派生，因此新增资源是去
  `@veren/forum-access` 登记，而不是来改这里。
- **敏感写入永远留痕。** `audit` 只能追加——能被编辑的审计轨迹就不是审计轨迹。
- **批处理报告每一项。** 一个失败绝不中断整批，因为运营者要求十二次封禁，就必须知道发生了哪十一次。

## 开发

```bash
pnpm --filter @veren/forum-console test
pnpm --filter @veren/forum-console typecheck
pnpm --filter @veren/forum-console build
```

源码的 JSDoc 一律双语（中/英）。
