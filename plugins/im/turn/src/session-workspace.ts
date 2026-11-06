/**
 * Where a turn's session lives: the agent+room(+workspace) session-map key,
 * the reverse split used for attribution, and the default workspace a session
 * runs in when the room binds none.
 *
 * The key stays two-part for an unbound room, so sessions created before room
 * workspace binding keep resuming; a bound room appends its canonical path as
 * a third part, so one agent+room runs one session per workspace.
 *
 * 回合会话的位置：智能体+房间（+工作区）会话映射键、归属反查用的拆分，以及房间未绑定工作区
 * 时会话运行的默认工作区。
 *
 * 未绑定房间的键保持两段式，因此工作区绑定之前创建的会话继续可恢复；绑定的房间把规范路径作为
 * 第三段附加，同一智能体+房间因此在每个工作区各有一个会话。
 *
 * @module @veren/im-turn/session-workspace
 */

import type { Context } from '@deepseek-ai/cordis'
// 类型-only：拉取 ctx.workspaceRegistry 的 declaration merging（会话 cwd 归属解析）
// / type-only: pulls the ctx.workspaceRegistry declaration merging (session cwd membership)
import type {} from '@deepseek-ai/dsh-workspace'

/**
 * The session-map key of one agent in one room, scoped to one workspace when
 * the room binds one.
 * 一个智能体在一个房间的会话映射键；房间绑定了工作区时带上工作区范围。
 * @param agentId - the agent participant id. 智能体参与者 id。
 * @param roomId - the room id. 房间 id。
 * @param workspacePath - the room's canonical workspace path, when bound. 房间绑定的规范工作区路径（有才有）。
 * @returns the two-part legacy key, or the three-part workspace-scoped key. 两段式历史键，或三段式工作区范围键。
 */
export function sessionKey(agentId: string, roomId: string, workspacePath?: string): string {
  const base = `${agentId}\u0000${roomId}`
  return workspacePath === undefined ? base : `${base}\u0000${workspacePath}`
}

/**
 * Split one session-map key back into the agent participant and room halves.
 * The workspace half is dropped: attribution names where the work happened,
 * not which directory it read.
 * 把一条会话映射键拆回智能体参与者与房间两半。工作区那半被丢弃：归属只说明工作发生在哪里，
 * 不说明它读了哪个目录。
 * @param key - one `agent_sessions` key. 一条 `agent_sessions` 键。
 * @returns the agent id and room id, or undefined for a key without a separator. 智能体 id 与房间 id；无分隔符的键返回 undefined。
 */
export function placeOfKey(key: string): { agentParticipantId: string; roomId: string } | undefined {
  const first = key.indexOf('\u0000')
  if (first < 0) return undefined
  const rest = key.slice(first + 1)
  const second = rest.indexOf('\u0000')
  return {
    agentParticipantId: key.slice(0, first),
    roomId: second < 0 ? rest : rest.slice(0, second),
  }
}

/**
 * Resolve the default workspace path for new sessions — same shape as
 * app-host's pageSessionWorkspace: the durable default when present, else the
 * oldest workspace; no registry or empty registry falls back to process.cwd().
 * 为新会话解析默认工作区路径——与 app-host 的 pageSessionWorkspace 同构：有持久默认用
 * 默认，否则取最早创建的工作区；无 registry 或空 registry 退回进程 cwd。
 * @param ctx - host context carrying `workspaceRegistry`. 携带 `workspaceRegistry` 的宿主上下文。
 * @returns the canonical path a session runs in. 会话运行的规范路径。
 */
export async function defaultWorkspacePath(ctx: Context): Promise<string> {
  try {
    const workspaces = ctx.workspaceRegistry.list()
    if (workspaces.length === 0) return process.cwd()
    const preferred = await ctx.workspaceRegistry.initializeDefault(async () => {
      throw new Error('im-turn: the default workspace already exists; the resolver must not run')
    }).catch(() => undefined)
    return preferred?.path ?? workspaces[workspaces.length - 1]!.path
  } catch {
    return process.cwd()
  }
}
