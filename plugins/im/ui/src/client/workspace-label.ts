/**
 * How a room's DSH workspace binding is read on screen: which path is current,
 * and the title/path pair the header chip and the info rail render.
 *
 * The binding itself is a host fact (`Room.workspacePath`, absent = deployment
 * default); this module only turns it plus the registry list into display data,
 * so the chip and the rail can never disagree.
 *
 * 房间的 DSH 工作区绑定在屏幕上怎么读：当前路径是哪一条，以及页头标签与信息栏渲染的
 * 标题/路径对。
 *
 * 绑定本身是宿主事实（`Room.workspacePath`，缺省 = 部署默认）；本模块只把它与注册表列表
 * 变成展示数据，因此标签与信息栏不可能各说各话。
 *
 * @module @veren/im-ui/client/workspace-label
 */

import type { Room, RoomWorkspaceOption } from './remote.ts'

/** The workspace one room currently runs in, as the panel displays it. */
/** 一个房间当前运行的工作区，以面板展示的形态表示。 */
export interface RoomWorkspaceView {
  readonly title: string
  /** The canonical path, when the host knows one. / 规范路径，宿主知道时才有。 */
  readonly path?: string
  /** This is the deployment default workspace. / 这是部署默认工作区。 */
  readonly isDefault: boolean
}

/** The path a room currently runs in: its binding, else the deployment default. */
/** 房间当前运行路径：自身绑定，否则部署默认。 */
export function currentWorkspacePath(room: Room, defaultWorkspacePath: string | undefined): string | undefined {
  return room.workspacePath ?? defaultWorkspacePath
}

/**
 * Resolve the display pair for one room. `undefined` means the host has told us
 * nothing usable (no registry, no binding), and the panel must render no
 * workspace affordance rather than invent one.
 * 解析一个房间的展示对。`undefined` 表示宿主没给出任何可用信息（无注册表、无绑定），面板
 * 因此不渲染任何工作区入口，而不是凭空造一个。
 */
export function roomWorkspaceOf(
  room: Room,
  workspaces: readonly RoomWorkspaceOption[],
  defaultWorkspacePath: string | undefined,
  defaultLabel: string,
): RoomWorkspaceView | undefined {
  const path = currentWorkspacePath(room, defaultWorkspacePath)
  const option = workspaces.find(candidate => candidate.path === path)
  if (option !== undefined) return { title: option.title, path: option.path, isDefault: option.isDefault }
  if (path !== undefined) return { title: path, path, isDefault: false }
  const fallback = workspaces.find(candidate => candidate.isDefault)
  if (fallback !== undefined) return { title: fallback.title, path: fallback.path, isDefault: true }
  return workspaces.length === 0 ? undefined : { title: defaultLabel, isDefault: false }
}
