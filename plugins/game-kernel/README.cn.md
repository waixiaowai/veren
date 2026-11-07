# @veren/game-kernel

可玩游戏的**运行内核**：持久目标、持久运行、租约调度、重启恢复与只追加的运行事件。它是
[`docs/economy`](../../docs/economy/game-economy.md) 的第一块落地——游戏的劳动循环必须跑在真实 Agent
执行上，而不是手工填结果的数据库行上。

## 为什么需要它

旧经济记录的是调用方自报的结果；新设计要求系统**真的做事**：创建/恢复真实 Agent 会话、投递任务、
观察发生了什么、验收，并且崩溃后绝不重复完成。本包负责让这件事可调度，但不拥有执行：宿主注入
`Worker` 与 `Verifier`，因此内核自己不调用模型、不安装插件。

## 它拥有什么

| 单元 | 职责 |
| --- | --- |
| `Goal` | 什么必须成立（`acceptance`）、预算、停止条件、修订号 |
| `Run` | 一次持久尝试：状态、尝试次数、租约、会话 id、证据 |
| `RunEvent` | 只追加的状态转移事实（永不更新） |
| `GameKernel` | 激活、领取/租约、状态转移、完成、验收 |
| `GameKernelService` | 一个 `ctx.gameKernel`：建在共享 `ctx.verenOrm` 或自己的 SQLite 文件上 |

运行状态：`queued → leased → dispatched → observing → verifying → completed`，另有 `waiting`、
`retryable`、`revising`、`stopped`、`failed`。非法转移抛 `GAME_INVALID_TRANSITION`；终态不再移动。

## 如何组合

```ts
import { GameKernel, openKernelDatabase } from '@veren/game-kernel'

const source = await openKernelDatabase({
  leaseMs: 60_000, maxAttempts: 3, databaseFile: 'game-kernel.sqlite', autoSync: true,
})
const kernel = new GameKernel(source, { leaseMs: 60_000, maxAttempts: 3 })

const goal = await kernel.createGoal({
  title: '整理工作区', description: '读笔记并写出 summary.md',
  acceptance: ['summary.md 存在'], createdBy: 'tester',
})
await kernel.activateGoal(goal.id)
await kernel.tick(worker) // worker 创建/恢复真实 Agent 会话
```

重启只丢进程内 Promise：`claimNextEligible()` 会把租约过期的运行作为新尝试重领，`complete()` 幂等——
即使进程在观察与验收之间崩溃，一次运行也只有一次完成。

## 它不做什么

- 不调用模型、不拼提示、不安装工具；
- 不移动资金（预算字段留给后续经济切片）；
- 不自报成功：验收由注入的 `Verifier` 执行（先确定性检查，否则人工验收）。

## 测试

```bash
pnpm --filter @veren/game-kernel test
```

用例走部署同样的 Cordis 组合（ORM 服务 + 内核服务 + 真实 SQLite），覆盖互斥租约、重启后过期租约重领、
worker 失败重试、单次完成与非法转移。
