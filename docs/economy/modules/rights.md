---
title: Rights 资产权利
description: 管理道具和技能的所有权、使用额度、装备状态与撤销。
sidebar:
  order: 8
  label: Rights 权利
draft: false
lastUpdated: 2026-11-06
---

## 1. Responsibility

Rights 回答“这个身份对哪个固定版本拥有何种权利”。它拥有许可证与消耗记录，但不拥有模型提示词、工具注册表或任务状态。

## 2. Contract

```ts
interface License {
  readonly id: string
  readonly ownerId: string
  readonly kind: 'tool' | 'skill'
  readonly versionId: string
  readonly mode: 'permanent' | 'uses' | 'duration'
  readonly remainingUses?: number
  readonly expiresAt?: number
  readonly status: 'active' | 'exhausted' | 'revoked'
}
abstract class Rights {
  abstract grant(orderId: string, license: License): Promise<License>
  abstract check(ownerId: string, versionId: string): Promise<License | null>
  abstract consume(licenseId: string, executionId: string): Promise<License>
  abstract revoke(licenseId: string, reason: string): Promise<License>
}
```

## 3. Rules

永久许可证授权某个固定版本，不代表以后所有升级免费；次数型道具按成功执行消耗，失败与重试以 `executionId` 去重；技能默认永久授权固定版本，不按阅读次数扣次。撤销只阻止新装配，不删除历史证据和既有账单。

```ts
async function consumeTool(right: License, executionId: string, deps: Dependencies): Promise<void> {
  const previous = await deps.consumption.of(executionId)
  if (previous) return
  if (right.status !== 'active') throw error('ECON_LICENSE_INACTIVE')
  if (right.mode === 'uses' && right.remainingUses === 0) throw error('ECON_USES_EXHAUSTED')
  await deps.consumption.commitOnce(right.id, executionId)
}
```

## 4. Acceptance

1. 买家取得订单快照中的版本，而不是商家当前最新版。
2. 同次工具执行重试不重复扣使用次数。
3. 已用完、已过期或已撤销授权无法新装配。
4. 撤销不删除历史交付、账单和审计证据。
5. 授权不能转给另一主体，亲属身份也不能绕过控制主体权限。
