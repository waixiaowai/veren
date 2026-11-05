---
title: 权限
description: 角色、权限码与路由映射，回答「该主体能否执行此操作」。
sidebar:
  order: 5
lastUpdated: 2026-11-05
---

## 1. Responsibility

access 负责把「角色 → 权限码 → 受控操作」三段关系维护清楚，并给接入层与运营台提供唯一判定入口；它不持有登录状态，也不实现具体业务动作。**外围域：** 它不承担内容价值，但它是运营台所有写操作的闸门，缺失会导致后台能力不可控。

与相邻模块的分界：account 提供主体与角色快照；console 只消费判定结果并做菜单可见性；业务模块的自有资源删除判定调用 access，而不是各写一套。

## 2. Features

| 能力 | 业务规则 |
| --- | --- |
| 权限定义 | 权限码形如 `dashboard.<资源>.<动作>`，必须带类型前缀；带分组、中英文名称与排序，供运营台权限树使用 |
| 角色 | 系统角色由种子数据维护（站长 owner），自定义角色由运营台创建；角色编码唯一 |
| 角色权限 | 角色与权限码多对多，同一对关系只允许一条 |
| 成员角色 | 成员可拥有多个角色，权限取并集；站长角色短路一切判定 |
| 判定 | 主体为空拒绝；站长直接通过；否则要求所需权限码中至少一个命中 |
| 路由映射 | 以「方法 + 路径」映射到权限码集合；未映射的管理路径按拒绝处理 |
| 自有资源判定 | 资源作者本人允许执行「管理自己内容」的低风险动作；否则要求具备对应权限码 |
| 前端可见性 | 运营台根据同一权限码集合决定菜单与按钮可见性，仅作体验，不构成安全边界 |

## 3. Contract

```ts
type PermissionGroup = "workspace" | "content" | "community" | "growth" | "system" | "logs";

interface PermissionDef {
  type: "dashboard";
  code: string;                     // 必须以 `${type}.` 开头
  group: PermissionGroup;
  nameZh: string;
  nameEn: string;
  sortNo: number;
}

interface Role {
  id: number;
  code: string;                     // 唯一，如 owner
  type: "system" | "custom";
  name: string;
  status: "active" | "disabled";
}

abstract class AccessControl {
  can(principal: Principal | null, code: string): boolean;
  canManageOwned(principal: Principal | null, ownerId: MemberId, code: string): boolean;
  requiredCodes(method: string, path: string): string[] | null;  // null 表示未映射
}
```

错误约定：未登录返回 1，无权限返回 2；两者在接入层中止请求，不进入业务服务。权限定义非法（缺分组、缺名称、码前缀不匹配）在启动或写入时直接失败，不带病运行。

## 4. Flow

以下伪代码说明接入层如何用一次判定决定请求是否进入业务层。

```ts
function guard(access: AccessControl, principal: Principal | null, method: string, path: string): void {
  const required = access.requiredCodes(method, path);
  if (required === null) throw noPermission();        // fail closed：未映射即拒绝
  if (!principal) throw notLogin();                   // 1
  if (principal.roles.includes("owner")) return;      // 站长短路
  if (!required.some((code) => access.can(principal, code))) throw noPermission(); // 2
}

function canManageOwned(principal: Principal | null, ownerId: MemberId, code: string): boolean {
  if (!principal) return false;
  if (principal.roles.includes("owner")) return true;
  if (principal.memberId === ownerId) return principal.permissions.includes(code);
  return principal.permissions.includes(code);
}
```

失败分支：路径未映射返回无权限而不是放行；主体角色被移除后，下一次请求立即失效（不做长缓存）；同一成员多角色时取并集，任一角色禁用则其权限整体移除。

## 5. Key Decisions

1. **判定只在服务端发生一次**：前端只做可见性。违反后果是绕过 UI 直接调接口即可越权。
2. **未映射默认拒绝**：新增管理接口必须显式登记权限码。违反后果是漏配接口默认对外开放。
3. **站长短路**：避免站长被自己配置的权限锁在门外。违反后果是站点无法自救。
4. **权限码稳定不重命名**：权限码已写入角色绑定与前端常量，改名等于改动数据。违反后果是存量角色失效。

## 6. Acceptance

| 编号 | 前置 | 操作 | 预期 |
| --- | --- | --- | --- |
| AC-1 | 普通成员 | 调用管理接口 | 返回 2，不进入业务逻辑 |
| AC-2 | 拥有「审核话题」权限的管理员 | 调用审核接口 | 通过判定并执行 |
| AC-3 | 同一管理员 | 调用未授予权限的配置写入接口 | 返回 2 |
| AC-4 | 站长 | 任意管理接口 | 全部通过，不依赖角色绑定 |
| AC-5 | 新增管理接口未登记权限码 | 调用该接口 | 返回 2（默认拒绝），需显式补登记 |
