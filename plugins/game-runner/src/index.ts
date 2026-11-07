/**
 * @veren/game-runner — the host side of the game kernel.
 *
 * It composes the kernel with a real `HostWorker` (create/resume a restricted
 * Agent session through the host, deliver one work message, confirm persistence)
 * and a deterministic `FileVerifier` (a goal passes only when every accepted file
 * exists). It also mounts a tiny JSON surface so a goal can be started without a
 * browser page, which is the trigger the runtime acceptance needs.
 *
 * @veren/game-runner — 游戏内核的宿主侧。
 *
 * 把内核与真实 `HostWorker`（经宿主创建/恢复受限 Agent 会话、投递一条工作消息、确认持久化）以及
 * 确定性 `FileVerifier`（验收项中每个文件都存在才通过）组合起来；另挂一个小型 JSON 面，使目标无需
 * 浏览器页面即可启动——这正是运行验收需要的触发器。
 *
 * @module @veren/game-runner
 */

import { GameRunnerService } from './service.ts'

export { GameRunnerService, Config, name as GAME_RUNNER_NAME } from './service.ts'
export type { Config as RunnerConfig, StartGoalInput, StartGoalResult } from './service.ts'
export { HostWorker, promptFor } from './host-worker.ts'
export type { HostWorkerSettings } from './host-worker.ts'
export { FileVerifier, targetOf } from './verifier.ts'
export type { AcceptanceTarget, FileVerifierSettings } from './verifier.ts'
export { RUNNER_HTTP_PREFIX } from './http.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** The game runner service. 游戏运行服务。 */
    gameRunner: GameRunnerService
  }
}

/** The Loader entry: the service class is the plugin. Loader 入口：服务类即插件。 */
export default GameRunnerService
