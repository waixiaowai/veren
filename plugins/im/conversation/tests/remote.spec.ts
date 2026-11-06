/**
 * The conversation remote's wiring: the panel invites members through the
 * `imConv` namespace, so the endpoint name, gateway service key, and the
 * acting participant must match the browser-side definition — otherwise the
 * invite button silently does nothing while the domain tests stay green.
 *
 * The same namespace lists the host's DSH workspaces, binds the deployment
 * default at creation, and switches a group room's binding: the panel's
 * workspace picker reads exactly these payload fields.
 *
 * 会话远端的接线：面板经 `imConv` 命名空间邀请成员，因此端点名、网关服务键与行动者必须与
 * 浏览器侧定义一致——否则邀请按钮会静默失效，而域测试全绿。
 *
 * 同一命名空间还列出宿主的 DSH 工作区、在创建时绑定部署默认、并切换群聊房间的绑定：面板的
 * 工作区选择器读的就是这些载荷字段。
 */

import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { remoteMethods } from '@deepseek-ai/dsh-typert-protocol'
import { ConvStorage } from '../src/store.ts'
import { RoomService } from '../src/rooms.ts'
import { PostService } from '../src/post.ts'
import { ReadService } from '../src/reads.ts'
import { ConversationFacade, ConversationToken } from '../src/service.ts'
import { ConversationRemoteService } from '../src/remote.ts'
import { MemoryTables } from './memory-tables.ts'

/** One workspace as the host registry lists it (the fake needs only these fields). */
/** 宿主注册表列出的一条工作区（假实现只需要这些字段）。 */
interface WorkspaceEntry {
  readonly id: string
  readonly title: string
  readonly path: string
}

const ALPHA: WorkspaceEntry = { id: 'ws-alpha', title: 'alpha', path: 'C:/ws/alpha' }
const DEFAULT_WORKSPACE: WorkspaceEntry = { id: 'ws-default', title: 'default-workspace', path: 'C:/ws/default' }
const WORKSPACES = [DEFAULT_WORKSPACE, ALPHA] as const

/** Fake-registry knobs; a `defaultPath` key that is present but undefined means "no default". */
/** 假注册表的旋钮；`defaultPath` 键存在但为 undefined 表示「没有默认」。 */
interface MountOptions {
  readonly workspaces?: readonly WorkspaceEntry[]
  readonly defaultPath?: string
}

/** One context with a real facade, a workspace-registry fake, and the remote. */
/** 一个装有真实门面、工作区注册表假实现与会话远端的 context。 */
function mounted(options: MountOptions = {}): { readonly facade: ConversationFacade; readonly remote: ConversationRemoteService } {
  const ctx = new Context()
  const store = new ConvStorage()
  store.attach(new MemoryTables())
  const rooms = new RoomService({ store, now: () => 1_000 })
  const post = new PostService({ store, rooms, now: () => 1_000 })
  const reads = new ReadService({ store, now: () => 1_000 })
  const facade = new ConversationFacade(rooms, post, reads)
  ctx.provide(ConversationToken, facade)
  const listed = options.workspaces ?? WORKSPACES
  const defaultPath = 'defaultPath' in options ? options.defaultPath : DEFAULT_WORKSPACE.path
  ctx.reflect.provide('workspaceRegistry', {
    list: () => listed,
    initializeDefault: async () => listed.find(entry => entry.path === defaultPath),
  })
  return { facade, remote: new ConversationRemoteService(ctx) }
}

describe('conversation remote', () => {
  it('binds the imConv namespace to the imConversationGateway service', () => {
    const { remote } = mounted()
    expect(remote.typertRemote.namespace).toBe('imConv')
    expect(remote.typertRemote.serviceKey).toBe('imConversationGateway')
  })

  it('exports addMembers as a direct invocation', () => {
    const { remote } = mounted()
    const names = remoteMethods(remote).map(marker => marker.exportName ?? marker.method)
    expect(names).toContain('addMembers')
    const addMembers = remoteMethods(remote)
      .find(marker => (marker.exportName ?? marker.method) === 'addMembers')
    expect(addMembers?.invocation).toEqual({ kind: 'direct' })
  })

  it('seats the picked members as the workspace owner', async () => {
    const { facade, remote } = mounted()
    const room = await facade.createRoom({ kind: 'group', memberIds: ['human:owner'] })
    const { room: seated } = await remote.addMembers({
      roomId: room.id,
      memberIds: ['agent:reviewer', 'human:person-1'],
    })
    expect(seated.members).toEqual(['human:owner', 'agent:reviewer', 'human:person-1'])
  })

  it('passes the domain refusal through for a direct room', async () => {
    const { facade, remote } = mounted()
    const room = await facade.createRoom({ kind: 'direct', memberIds: ['human:owner', 'agent:default'] })
    await expect(remote.addMembers({ roomId: room.id, memberIds: ['agent:reviewer'] }))
      .rejects.toMatchObject({ code: 'STATE_CONFLICT' })
  })

  it('lists the registry workspaces and marks the deployment default', async () => {
    const { facade, remote } = mounted()
    await facade.createRoom({ kind: 'group', memberIds: ['human:owner'] })
    const payload = await remote.rooms()
    expect(payload.workspaces).toEqual([
      { id: 'ws-default', title: 'default-workspace', path: 'C:/ws/default', isDefault: true },
      { id: 'ws-alpha', title: 'alpha', path: 'C:/ws/alpha', isDefault: false },
    ])
    expect(payload.defaultWorkspacePath).toBe('C:/ws/default')
  })

  it('returns an empty workspace list when the registry holds nothing', async () => {
    const { remote } = mounted({ workspaces: [], defaultPath: undefined })
    const payload = await remote.rooms()
    expect(payload.workspaces).toEqual([])
    expect(payload.defaultWorkspacePath).toBeUndefined()
  })

  it('binds the deployment default when creation names no workspace', async () => {
    const { remote } = mounted()
    const { room } = await remote.createRoom({ kind: 'group', memberIds: ['human:owner'] })
    expect(room.workspacePath).toBe('C:/ws/default')
  })

  it('keeps an explicitly listed workspace path at creation', async () => {
    const { remote } = mounted()
    const { room } = await remote.createRoom({
      kind: 'group',
      memberIds: ['human:owner'],
      workspacePath: ALPHA.path,
    })
    expect(room.workspacePath).toBe(ALPHA.path)
  })

  it('rejects a creation workspace path the registry does not list', async () => {
    const { remote } = mounted()
    await expect(remote.createRoom({
      kind: 'group',
      memberIds: ['human:owner'],
      workspacePath: 'C:/ws/ghost',
    })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' })
  })

  it('switches a group room onto a listed workspace', async () => {
    const { facade, remote } = mounted()
    const { room } = await remote.createRoom({ kind: 'group', memberIds: ['human:owner'] })
    const switched = await remote.setRoomWorkspace({ roomId: room.id, workspacePath: ALPHA.path })
    expect(switched.room.workspacePath).toBe(ALPHA.path)
    expect(facade.room(room.id)?.workspacePath).toBe(ALPHA.path)
  })

  it('rejects a switch onto an unknown workspace path and changes nothing', async () => {
    const { facade, remote } = mounted()
    const { room } = await remote.createRoom({ kind: 'group', memberIds: ['human:owner'] })
    await expect(remote.setRoomWorkspace({ roomId: room.id, workspacePath: 'C:/ws/ghost' }))
      .rejects.toMatchObject({ code: 'INVALID_ARGUMENT' })
    expect(facade.room(room.id)?.workspacePath).toBe('C:/ws/default')
  })
})
