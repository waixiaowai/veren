# @veren/forum-access

「该主体能否执行该操作」的唯一回答者，接口守卫与运营台菜单可见性共用同一个答案。

## 什么时候用它

当一次请求必须按权限码而不是手写 `if` 来放行或拒绝时依赖本包：管理路由映射表、站长短路、自有资源判定，以及从成员到角色到权限集的解析。

**不要**用它保存登录态。access 不持有会话、不解析令牌：account 模块把 `Principal` 交给它，它只读取。

## 它包含什么

| 模块 | 内容 |
| --- | --- |
| `permissions.ts` | 权限目录（每个 `dashboard.<资源>.<动作>` 码、分组、中英文名、排序号）、`validateCatalogue` 与格式校验 |
| `guard.ts` | `Principal`、`can`、`canManageOwned`、带 `requiredCodes` 的管理路由映射、以及唯一执行点 `guard` |
| `roles.ts` | 角色与关联记录、`effectivePermissions` / `effectiveRoles`、`planAssignment`、`unknownCodes` |

## 它强制执行的规范

- **默认拒绝。** 没人登记的管理路径以 `2` 被拒，绝不因为遗漏而放行。新增管理路由即意味着登记它的权限码。
- **站长短路。** 无论权限绑定怎么写，站点永远能自救。
- **作者身份不是能力。** `canManageOwned` 对资源作者本人仍然要求该权限码；仅仅作为作者永远不构成授权。
- **停用角色立即停止贡献。** 权限集在每次请求时解析，而不是跨角色状态变化缓存。
- **界面与接口答案一致。** `visible` 就是 `can` 本身，因此页面不可能提供一个接口随后会拒绝的动作。

## 开发

```bash
pnpm --filter @veren/forum-access test
pnpm --filter @veren/forum-access typecheck
pnpm --filter @veren/forum-access build
```

源码的 JSDoc 一律双语（中/英）。
