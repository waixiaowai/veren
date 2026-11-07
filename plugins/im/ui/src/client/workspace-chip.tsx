/**
 * The room header's workspace affordance: on a group room, a chip that opens the
 * room's DSH-workspace picker; on a direct room, a read-only line (a private
 * conversation is not the place to rewire where turns run).
 *
 * The list is a host fact (`imConv.rooms()` publishes the registry), the binding
 * is a host fact (`Room.workspacePath`), and the choice is a host write — this
 * component only holds "menu open?" and a pending guard. Keyboard: Enter/Space
 * opens (the chip is a button), Escape closes, an outside pointer closes, and
 * focus always returns to the chip.
 *
 * 房间页头的工作区入口：群聊给一个打开工作区选择器的标签，私聊给一行只读文字（私聊不是重新
 * 指定回合运行位置的地方）。
 *
 * 列表是宿主事实（`imConv.rooms()` 发布注册表），绑定是宿主事实（`Room.workspacePath`），
 * 选择是宿主写入——本组件只持有「菜单开着吗」与一个在途保护。键盘：Enter/Space 打开（标签
 * 本身就是按钮）、Escape 关闭、点击外部关闭，焦点始终回到标签上。
 *
 * @module @veren/im-ui/client/workspace-chip
 */

import { useEffect, useRef, useState, type RefObject } from 'react'
import type { ImKey } from './locales.ts'
import type { Room, RoomWorkspaceOption } from './remote.ts'
import { currentWorkspacePath, roomWorkspaceOf } from './workspace-label.ts'

/** Props of {@link WorkspaceChip}. */
export interface WorkspaceChipProps {
  readonly room: Room
  readonly t: (key: ImKey) => string
  readonly workspaces: readonly RoomWorkspaceOption[]
  readonly defaultWorkspacePath: string | undefined
  /** Bind the room to one workspace path; resolves whether the host committed. */
  /** 把房间绑定到某个工作区路径；返回宿主是否写入成功。 */
  readonly onPick: (workspacePath: string) => Promise<boolean>
}

/** One room's workspace affordance, or nothing when the host knows no registry. */
/** 一个房间的工作区入口；宿主没有注册表时什么都不渲染。 */
export function WorkspaceChip(props: WorkspaceChipProps): React.JSX.Element | null {
  const { room, t, workspaces, defaultWorkspacePath } = props
  const current = roomWorkspaceOf(room, workspaces, defaultWorkspacePath, t('workspaceDefault'))
  if (current === undefined) return null
  if (room.kind === 'group' && workspaces.length > 0) {
    return <WorkspaceSwitcher room={room} t={t} workspaces={workspaces} defaultWorkspacePath={defaultWorkspacePath} current={current.title} onPick={props.onPick} />
  }
  return (
    <span className="im-room-workspace" title={current.path ?? current.title}>
      <span className="im-room-workspace-label">{t('workspaceLabel')} · </span>
      <span className="im-room-workspace-title">{current.title}</span>
    </span>
  )
}

/** The group room's switcher: the chip plus its listbox while open. */
function WorkspaceSwitcher(props: {
  readonly room: Room
  readonly t: (key: ImKey) => string
  readonly workspaces: readonly RoomWorkspaceOption[]
  readonly defaultWorkspacePath: string | undefined
  readonly current: string
  readonly onPick: (workspacePath: string) => Promise<boolean>
}): React.JSX.Element {
  const menu = useWorkspaceMenu(props.onPick)
  return (
    <div ref={menu.wrapRef} className="im-workspace" onKeyDown={menu.onKeyDown}>
      <ChipButton
        chipRef={menu.chipRef}
        t={props.t}
        current={props.current}
        open={menu.open}
        pending={menu.pending}
        onToggle={menu.toggle}
      />
      {menu.open && (
        <WorkspaceMenu
          room={props.room}
          t={props.t}
          workspaces={props.workspaces}
          defaultWorkspacePath={props.defaultWorkspacePath}
          onPick={menu.pick}
        />
      )}
    </div>
  )
}

/** The switcher's view state: menu open, write in flight, and the dismissal rules. */
/** 切换器的视图状态：菜单是否打开、写入是否在途，以及关闭规则。 */
function useWorkspaceMenu(onPick: (workspacePath: string) => Promise<boolean>): {
  readonly open: boolean
  readonly pending: boolean
  readonly wrapRef: RefObject<HTMLDivElement | null>
  readonly chipRef: RefObject<HTMLButtonElement | null>
  readonly toggle: () => void
  readonly pick: (workspacePath: string) => void
  readonly onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => void
} {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const chipRef = useRef<HTMLButtonElement | null>(null)
  const close = (): void => { setOpen(false); chipRef.current?.focus() }
  useOutsideDismiss(open, wrapRef, close)
  const pick = (workspacePath: string): void => {
    close()
    setPending(true)
    void onPick(workspacePath).finally(() => { setPending(false) })
  }
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'Escape' || !open) return
    event.preventDefault()
    close()
  }
  return { open, pending, wrapRef, chipRef, toggle: () => { setOpen(value => !value) }, pick, onKeyDown }
}

/** The chip itself: the trigger that announces the menu and the current title. */
function ChipButton(props: {
  readonly chipRef: RefObject<HTMLButtonElement | null>
  readonly t: (key: ImKey) => string
  readonly current: string
  readonly open: boolean
  readonly pending: boolean
  readonly onToggle: () => void
}): React.JSX.Element {
  const { t } = props
  return (
    <button
      ref={props.chipRef}
      type="button"
      className="im-workspace-chip"
      aria-haspopup="listbox"
      aria-expanded={props.open}
      aria-label={`${t('workspaceSwitch')}：${props.current}`}
      disabled={props.pending}
      onClick={props.onToggle}
    >
      <span className="im-workspace-chip-label">{t('workspaceLabel')} · </span>
      <span className="im-workspace-chip-title">{props.current}</span>
      <Caret />
    </button>
  )
}

/** The open picker: every workspace, the hint, and the list's own scroll. */
function WorkspaceMenu(props: {
  readonly room: Room
  readonly t: (key: ImKey) => string
  readonly workspaces: readonly RoomWorkspaceOption[]
  readonly defaultWorkspacePath: string | undefined
  readonly onPick: (workspacePath: string) => void
}): React.JSX.Element {
  const { t } = props
  return (
    <div className="im-workspace-menu" role="listbox" aria-label={t('workspaceChoose')}>
      <WorkspaceOptions
        workspaces={props.workspaces}
        currentPath={currentWorkspacePath(props.room, props.defaultWorkspacePath)}
        pickerLabel={t('workspaceChoose')}
        defaultLabel={t('workspaceDefault')}
        onPick={props.onPick}
      />
      <p className="im-workspace-hint">{t('workspaceHint')}</p>
    </div>
  )
}

/** The option rows: title, path, and a check mark on the room's current one. */
function WorkspaceOptions(props: {
  readonly workspaces: readonly RoomWorkspaceOption[]
  readonly currentPath: string | undefined
  readonly pickerLabel: string
  readonly defaultLabel: string
  readonly onPick: (workspacePath: string) => void
}): React.JSX.Element {
  return (
    <div className="im-workspace-list">
      {props.workspaces.map(workspace => {
        const selected = workspace.path === props.currentPath
        return (
          <button
            key={workspace.id}
            type="button"
            role="option"
            aria-selected={selected}
            aria-label={`${props.pickerLabel}：${workspace.title}`}
            className={selected ? 'im-workspace-option im-workspace-option-on' : 'im-workspace-option'}
            onClick={() => { props.onPick(workspace.path) }}
          >
            <span className="im-workspace-option-text">
              <span className="im-workspace-option-title">
                <span className="im-workspace-option-label">{workspace.title}</span>
                {workspace.isDefault && <span className="im-badge im-workspace-tag">{props.defaultLabel}</span>}
              </span>
              <span className="im-workspace-option-path" title={workspace.path}>{workspace.path}</span>
            </span>
            {selected && <Check />}
          </button>
        )
      })}
    </div>
  )
}

/** Close the menu when a pointer lands outside the chip wrapper. */
/** 指针落在标签容器之外时关闭菜单。 */
function useOutsideDismiss(open: boolean, wrapRef: RefObject<HTMLDivElement | null>, close: () => void): void {
  useEffect(() => {
    if (!open) return
    const onDown = (event: PointerEvent): void => {
      const node = wrapRef.current
      if (node !== null && event.target instanceof Node && node.contains(event.target)) return
      close()
    }
    document.addEventListener('pointerdown', onDown)
    return () => { document.removeEventListener('pointerdown', onDown) }
  }, [open, wrapRef, close])
}

/** The downward caret that marks the chip as a menu trigger. */
function Caret(): React.JSX.Element {
  return (
    <svg className="im-workspace-caret" viewBox="0 0 12 12" width="10" height="10" fill="none" aria-hidden="true">
      <path d="M2.5 4.5L6 8l3.5-3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** The check mark on the selected workspace. / 选中的工作区上的对勾。 */
function Check(): React.JSX.Element {
  return (
    <svg className="im-workspace-check" viewBox="0 0 12 12" width="12" height="12" fill="none" aria-hidden="true">
      <path d="M2 6.5l2.5 2.5L10 3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
