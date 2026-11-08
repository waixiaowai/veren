/**
 * @veren/game-kernel — the playable game's runnable kernel.
 *
 * One Cordis service (`ctx.gameKernel`) over persistent goals, durable runs,
 * lease-based scheduling, restart recovery and append-only run events. Real
 * execution and verification are host seams, so this package can be composed in
 * tests without a model and in the host with a real Agent worker.
 *
 * @veren/game-kernel — 可玩游戏的运行内核。
 *
 * 一个 Cordis 服务（`ctx.gameKernel`）：持久目标、持久运行、租约调度、重启恢复与只追加的运行事件。
 * 真实执行与验收是宿主接缝，因此本包既能在测试里脱离模型组合，也能在宿主里接真实 Agent worker。
 *
 * @module @veren/game-kernel
 */

import type { GameKernel } from './kernel.ts'
import { GameKernelService } from './service.ts'

export {
  GameKernel,
  type CreateGoalInput, type Delivery, type DeliveryFactory, type Planner, type PlannerInput, type TickResult, type VerifyVerdict,
} from './kernel.ts'
export { GameKernelService, Config, name as GAME_KERNEL_NAME } from './service.ts'
export { KERNEL_ENTITIES, GoalSchema, RunSchema, RunEventSchema, OutboxSchema } from './entities.ts'
export type { GoalEntity, OutboxEntity, RunEntity, RunEventEntity } from './entities.ts'
export { OutboxBook } from './outbox.ts'
export { DEFAULT_SNAPSHOT_CAPS, hashFile, isInside, isInsideReal, snapshotWorkspace, type SnapshotCaps } from './snapshot.ts'
export { RUN_TRANSITIONS, canTransition, isTerminal, KernelError } from './states.ts'
export type { KernelErrorCode } from './states.ts'
export { RunWrites, fenceOf } from './fencing.ts'
export type { RunFence } from './fencing.ts'
export { GoalBook } from './goals.ts'
export { RunReads } from './reads.ts'
export { RunScheduler } from './scheduling.ts'
export { toGoal, toRun } from './rows.ts'
export { DEFAULT_KERNEL_SETTINGS, missingKernelEntities, openKernelDatabase } from './database.ts'
export type { KernelSettings } from './database.ts'
export {
  DEFAULT_KERNEL_CONFIG, backoffUntil,
  type DispatchInput, type DispatchRecovery, type DispatchResult, type GoalRow, type GoalState,
  type KernelConfig, type OutboxRow, type RunEventRow,
  type RunPlan, type RunRow, type RunState, type SnapshotFile, type StopConditions, type Verifier, type Worker,
  type WorkspaceReader, type WorkspaceSnapshot,
} from './types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** The game kernel service. 游戏内核服务。 */
    gameKernel: GameKernelService
  }
}

export type { GameKernel as GameKernelFace }

/** The Loader entry: the service class is the plugin. Loader 入口：服务类即插件。 */
export default GameKernelService
