# @veren/forum-config

站点的强类型配置：每个模块读取的一份缓存快照、运营台驱动的唯一受控写入路径，以及一份不含凭据的匿名投影。

## 什么时候用它

当论坛的某个模块需要一个站点级开关或边界而不是硬编码常量时依赖本包：内容模块是否开启、发帖是否需要邮箱验证或验证码、会话令牌有效期、问答悬赏区间、附件白名单与大小上限、哪些登录方式开启、按消息类型的通知渠道、注入脚本、字典。

**不要**从论坛之外依赖它：外部使用者用 `@veren/forum`。

## 它包含什么

| 模块 | 内容 |
| --- | --- |
| `snapshot.ts` | `ConfigSnapshot` 及其各段、`DEFAULT_CONFIG`、`mergeConfig`（部分补丁只合并不替换） |
| `validate.ts` | `validateConfigPatch`：每条规则对应 config.md 或 trust.md 的一处条款，以点分字段路径报告 |
| `public-face.ts` | `publicConfigOf`：访客可见子集，另有 `moduleOpen` 与可用登录方式 |
| `service.ts` | `ConfigService`：缓存版 `snapshot()`；先校验后写任一键的 `save()`；提交后 `invalidate()` |

## 它强制执行的规范

- **缺键永远不是错误。** 取默认值，因此新增键的升级不会让站点起不来。
- **先校验，后一次提交全部键。** 非法补丁一个键都不写；旧配置继续服务，运营者看到字段级错误。
- **凭据永不进入访客面。** 匿名公布某个值的唯一途径是把它加进 `publicConfigOf`——「漏掉」永远是有意的。
- **缓存失效发生在提交之后**，绝不之前：失败的写入不该让读者去重载数据库从未接受的值。

## 开发

```bash
pnpm --filter @veren/forum-config test
pnpm --filter @veren/forum-config typecheck
pnpm --filter @veren/forum-config build
```

源码的 JSDoc 一律双语（中/英）。
