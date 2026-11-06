/**
 * Reading a room's workspace binding on screen: which path is current and what
 * the header chip / info rail render. The binding is a host fact; the fallbacks
 * are the panel's, so they get pinned here without a browser.
 *
 * 阅读房间的工作区绑定：当前路径是哪一条，以及页头标签 / 信息栏渲染什么。绑定是宿主事实，
 * 回落规则是面板的，因此在没有浏览器的情况下钉在这里。
 */

import { describe, expect, it } from 'vitest'
import type { Room, RoomWorkspaceOption } from '../src/client/remote.ts'
import { currentWorkspacePath, roomWorkspaceOf } from '../src/client/workspace-label.ts'

const DEFAULT_LABEL = '默认工作区'
const WORKSPACES: readonly RoomWorkspaceOption[] = [
  { id: 'ws-default', title: '默认工作区', path: '/w/default', isDefault: true },
  { id: 'ws-cms', title: 'cms', path: '/w/cms', isDefault: false },
]

/** One room with the fields the label logic reads. */
function roomOf(workspacePath?: string): Room {
  return {
    id: 'conv-1',
    kind: 'group',
    members: ['human:owner'],
    createdAt: 1,
    updatedAt: 1,
    ...(workspacePath === undefined ? {} : { workspacePath }),
  }
}

describe('currentWorkspacePath', () => {
  it('prefers the room binding over the deployment default', () => {
    expect(currentWorkspacePath(roomOf('/w/cms'), '/w/default')).toBe('/w/cms')
  })

  it('falls back to the deployment default', () => {
    expect(currentWorkspacePath(roomOf(), '/w/default')).toBe('/w/default')
  })

  it('stays undefined when neither is known', () => {
    expect(currentWorkspacePath(roomOf(), undefined)).toBeUndefined()
  })
})

describe('roomWorkspaceOf', () => {
  it('resolves the binding to the registry title and path', () => {
    expect(roomWorkspaceOf(roomOf('/w/cms'), WORKSPACES, '/w/default', DEFAULT_LABEL))
      .toEqual({ title: 'cms', path: '/w/cms', isDefault: false })
  })

  it('shows the path alone when the registry does not list it', () => {
    expect(roomWorkspaceOf(roomOf('/w/gone'), WORKSPACES, undefined, DEFAULT_LABEL))
      .toEqual({ title: '/w/gone', path: '/w/gone', isDefault: false })
  })

  it('reads the unbound room as the deployment default', () => {
    expect(roomWorkspaceOf(roomOf(), WORKSPACES, '/w/default', DEFAULT_LABEL))
      .toEqual({ title: '默认工作区', path: '/w/default', isDefault: true })
  })

  it('falls back to the registry default when the host names no path', () => {
    expect(roomWorkspaceOf(roomOf(), WORKSPACES, undefined, DEFAULT_LABEL))
      .toEqual({ title: '默认工作区', path: '/w/default', isDefault: true })
  })

  it('renders nothing usable when the host publishes no registry and no binding', () => {
    expect(roomWorkspaceOf(roomOf(), [], undefined, DEFAULT_LABEL)).toBeUndefined()
  })
})
