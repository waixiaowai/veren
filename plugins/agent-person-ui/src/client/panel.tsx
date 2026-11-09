/**
 * The person panel: one observable over the Remote namespace, persons as
 * avatar cards, and the create/edit dialog.
 *
 * Props are derived framework shares (PropsRuntime/InjectFace/PropsLocale); the
 * component holds only view state and never touches ctx. Controls and the
 * dialog are DSH primitives (`Button`, `Tag`, `Modal`) so the page inherits the
 * theme's fills, strokes, radii, elevation, mask and focus lifecycle instead of
 * drawing a second control family; only layout classes live in this package's
 * sheets.
 *
 * The form lives in `person-form.tsx` and the dialog in `person-dialog.tsx`, so
 * this file stays the list chrome: cards, header and the roster state.
 *
 * 人面板：远端命名空间之上的一个可观察对象、头像卡片列表，以及新建/编辑对话框。
 *
 * props 全部是派生框架共享（PropsRuntime/InjectFace/PropsLocale）；组件只持视图状态，不碰 ctx。控件与对话框都是
 * DSH 原语（`Button`、`Tag`、`Modal`），页面因此继承主题的填充、描边、圆角、阴影、遮罩与焦点生命周期，而不是另画
 * 一套控件；本包的样式表里只有布局类。
 *
 * 表单住在 `person-form.tsx`、对话框住在 `person-dialog.tsx`，因此本文件保持为列表外壳：卡片、头部与名册状态。
 *
 * @module @veren/agent-person-ui/client/panel
 */

import { useState } from 'react'
import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { NewPersonInput, PersonPatchInput, PersonView } from './remote.ts'
import { professionLabel, type Translate } from './person-labels.ts'
import { PersonDialog } from './person-dialog.tsx'

/** The snapshot the observable publishes. 可观察对象发布的快照。 */
export interface PersonPanelSnapshot {
  readonly persons: readonly PersonView[]
  /** The professions the deployment configures, beyond the roster's own. 部署配置的职业（名册之外）。 */
  readonly configuredProfessions: readonly string[]
  readonly status: 'loading' | 'ready' | 'error'
  readonly error: string
}

/** One person card's actions plus the roster snapshot. 一个人卡片的动作加名册快照。 */
export interface PersonPanelInjected {
  readonly hooks: {
    readonly persons: HostObservable<PersonPanelSnapshot>
  }
  readonly onCreate: (input: NewPersonInput) => Promise<PersonView>
  readonly onUpdate: (input: PersonPatchInput) => Promise<PersonView>
  readonly onDepart: (id: string) => Promise<PersonView>
  readonly onRestore: (id: string) => Promise<PersonView>
}

/** Props of {@link PersonPanel}, derived from the framework shares. */
export type PersonPanelProps = PropsRuntime<'main'>
  & InjectFace<PersonPanelInjected>
  & PropsLocale<'agentPerson'>

/** The avatar: the URL when present, else the initial tile. 头像：有 URL 用 URL，否则首字母瓦片。 */
function Avatar(props: { readonly person: PersonView }): React.JSX.Element {
  if (props.person.avatarUrl !== undefined && props.person.avatarUrl !== '') {
    return <img className="person-avatar" src={props.person.avatarUrl} alt="" loading="lazy" />
  }
  const initial = Array.from(props.person.name.trim())[0]?.toUpperCase() ?? '?'
  return <span className="person-avatar" aria-hidden="true">{initial}</span>
}

/** One person's card: avatar, names, professions, age, story and its two actions. 一个人的卡片：头像、名字、职业、年龄、故事与两个动作。 */
function PersonCard(props: {
  readonly person: PersonView
  readonly t: Translate
  readonly onEdit: () => void
  readonly onDepart: () => void
  readonly onRestore: () => void
}): React.JSX.Element {
  const { person, t } = props
  const departed = person.departedAt !== undefined
  return (
    <li className={departed ? 'person-card person-card-departed' : 'person-card'}>
      <Avatar person={person} />
      <div className="person-card-body">
        <div className="person-card-name">
          <strong>{person.nickname ?? person.name}</strong>
          {person.nickname !== undefined && <span className="person-realname">{person.name}</span>}
          {departed && <Tag tone="danger">{t('departedMark')}</Tag>}
        </div>
        <div className="person-card-professions">
          {person.professions.map(id => (
            <Tag key={id} tone={id === person.primaryProfession ? 'info' : 'neutral'}>
              {id === person.primaryProfession ? `${t('primaryBadge')}·${professionLabel(t, id)}` : professionLabel(t, id)}
            </Tag>
          ))}
          {person.age !== undefined && <span className="person-age">{person.age}</span>}
        </div>
        {person.story !== undefined && <p className="person-story">{person.story}</p>}
      </div>
      <div className="person-card-actions">
        <Button size="sm" variant="ghost" onClick={props.onEdit}>{t('editAction')}</Button>
        {departed
          ? <Button size="sm" variant="ghost" onClick={props.onRestore}>{t('restoreAction')}</Button>
          : <Button size="sm" variant="ghost" onClick={props.onDepart}>{t('departAction')}</Button>}
      </div>
    </li>
  )
}

/**
 * The profession choices: the roster's professions ∪ the deployment's configured ones.
 *
 * An empty roster still needs choices, or the form can never submit its own
 * required field.
 * 职业可选项：名册已有的职业 ∪ 部署配置的职业。空名册也必须有可选项，否则表单永远提交不了它自己的必填字段。
 * @param snapshot - the roster snapshot.
 * @returns the sorted choices.
 */
function rosterOptionsOf(snapshot: PersonPanelSnapshot): readonly string[] {
  return [...new Set([
    ...snapshot.persons.flatMap(person => person.professions),
    ...snapshot.configuredProfessions,
  ])].sort()
}

/** The panel header: title and the create action, disabled while a dialog is open. 面板头：标题与新建动作，对话框打开时禁用。 */
function PersonPanelHeader(props: {
  readonly disabled: boolean
  readonly t: Translate
  readonly onCreate: () => void
}): React.JSX.Element {
  return (
    <div className="page-header">
      <h1 className="page-title">{props.t('panel')}</h1>
      <Button variant="primary" disabled={props.disabled} onClick={props.onCreate}>{props.t('createAction')}</Button>
    </div>
  )
}

/** The roster list: one card per person, its actions bound to the roster writes. 名册列表：一人一张卡片，动作绑定到名册写入。 */
function PersonRoster(props: {
  readonly persons: readonly PersonView[]
  readonly t: Translate
  readonly onEdit: (person: PersonView) => void
  readonly onDepart: (id: string) => void
  readonly onRestore: (id: string) => void
}): React.JSX.Element {
  return (
    <ul className="person-list">
      {props.persons.map(person => (
        <PersonCard
          key={person.id}
          person={person}
          t={props.t}
          onEdit={() => { props.onEdit(person) }}
          onDepart={() => { props.onDepart(person.id) }}
          onRestore={() => { props.onRestore(person.id) }}
        />
      ))}
    </ul>
  )
}

/** The roster's three ambient states: the hint, a load failure and the empty roster. 名册的三种环境状态：提示、加载失败与空名册。 */
function RosterStates(props: {
  readonly snapshot: PersonPanelSnapshot
  readonly open: boolean
  readonly t: Translate
}): React.JSX.Element {
  const { snapshot, t } = props
  return (
    <>
      <p className="page-hint">{t('panelHint')}</p>
      {snapshot.status === 'error' && <p className="page-error">{t('loadError')}：{snapshot.error}</p>}
      {snapshot.status === 'ready' && snapshot.persons.length === 0 && !props.open && (
        <p className="page-empty">{t('empty')}</p>
      )}
    </>
  )
}

/**
 * The panel body: roster, actions, and the dialog that opens for create/edit.
 * @param props - the framework shares plus the roster inject face.
 * @returns the panel.
 */
export function PersonPanel(props: PersonPanelProps) {
  const snapshot = props.usePersons(state => state)
  const [editing, setEditing] = useState<PersonView | undefined>(undefined)
  const [creating, setCreating] = useState(false)
  const t: Translate = props.t
  const open = creating || editing !== undefined
  const close = (): void => { setCreating(false); setEditing(undefined) }
  return (
    <div className="page">
      <PersonPanelHeader disabled={open} t={t} onCreate={() => { setEditing(undefined); setCreating(true) }} />
      <RosterStates snapshot={snapshot} open={open} t={t} />
      <PersonRoster
        persons={snapshot.persons}
        t={t}
        onEdit={person => { setCreating(false); setEditing(person) }}
        onDepart={id => { void props.onDepart(id) }}
        onRestore={id => { void props.onRestore(id) }}
      />
      <PersonDialog
        open={open}
        editing={editing}
        professions={rosterOptionsOf(snapshot)}
        t={t}
        onClose={close}
        onCreate={props.onCreate}
        onUpdate={props.onUpdate}
      />
    </div>
  )
}
