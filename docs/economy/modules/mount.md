---
title: Mount 能力装配
description: 把有效授权与固定版本变成会话实际可用的道具和技能，属于外围桥梁。
sidebar:
  order: 10
  label: Mount 装配
draft: false
lastUpdated: 2026-11-06
---

## 1. Responsibility

Mount 将权利映射为运行能力。装配道具是注册行动能力；装配技能是让模型可发现并在需要时读取任务方法。只购买而未成功装配时，不能声称已经学会。

## 2. Contract

```ts
interface MountPlan {
  readonly personId: string
  readonly sessionId: string
  readonly compositionId: string
  readonly toolVersionIds: readonly string[]
  readonly skillVersionIds: readonly string[]
}
interface MountResult {
  readonly sessionId: string
  readonly mounted: readonly string[]
  readonly rejected: readonly { versionId: string; code: string }[]
}
abstract class Mounts {
  abstract assemble(plan: MountPlan): Promise<MountResult>
}
```

```ts
async function assemble(plan: MountPlan, deps: Dependencies): Promise<MountResult> {
  const eligible = await deps.rights.filterActive(plan)
  const resolved = await deps.registry.resolveExactVersions(eligible)
  const session = await deps.sessions.createWithFrozenComposition(resolved)
  return deps.audit.recordMount(session.id, resolved)
}
```

按既有场景方案采用创建时冻结组合的会话，不在会话中途改变工具和提示词前缀。缺少依赖、版本下架、许可证失效或安全校验失败时拒绝该项并报告稳定错误；部分成功必须列出未装配项，不能整体显示“已装备”。

## 3. Acceptance

1. 有权利但无实际注册能力时明确失败，不假装已学会。
2. 技能只在依赖道具同时可用时装配。
3. 新会话重放同一计划得到同一版本集合。
4. 授权撤销后新会话不可装配，历史日志不被修改。
