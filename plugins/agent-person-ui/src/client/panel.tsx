/**
 * The person panel: one observable over the Remote namespace, persons as
 * avatar cards, and the create/edit form. Props are derived framework shares
 * (PropsRuntime/InjectFace/PropsLocale); the component holds only view state
 * and never touches ctx.
 * 人面板：远端命名空间之上的一个可观察对象、头像卡片列表与新建/编辑表单。props 全部
 * 是派生框架共享（PropsRuntime/InjectFace/PropsLocale）；组件只持视图状态，不碰 ctx。
 */

import { useState } from 'react'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { NewPersonInput, PersonPatchInput, PersonView } from './remote.ts'

/** The snapshot the observable publishes. 可观察对象发布的快照。 */
export interface PersonPanelSnapshot {
  readonly persons: readonly PersonView[]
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
    return (
      <img className="person-avatar" src={props.person.avatarUrl} alt="" loading="lazy" />
    )
  }
  const initial = Array.from(props.person.name.trim())[0]?.toUpperCase() ?? '?'
  return <span className="person-avatar person-avatar-fallback" aria-hidden="true">{initial}</span>
}

/** The create/edit form; empty `editing` means create. 新建/编辑表单；`editing` 为空即新建。 */
function PersonForm(props: {
  readonly editing: PersonView | undefined
  readonly professions: readonly string[]
  readonly t: (key: 'nameLabel' | 'nicknameLabel' | 'ageLabel' | 'avatarLabel' | 'storyLabel' | 'professionsLabel' | 'saveAction' | 'cancelAction') => string
  readonly onCancel: () => void
  readonly onSubmit: (input: NewPersonInput) => Promise<void>
}): React.JSX.Element {
  const [name, setName] = useState(props.editing?.name ?? '')
  const [nickname, setNickname] = useState(props.editing?.nickname ?? '')
  const [age, setAge] = useState(props.editing?.age === undefined ? '' : String(props.editing.age))
  const [avatarUrl, setAvatarUrl] = useState(props.editing?.avatarUrl ?? '')
  const [story, setStory] = useState(props.editing?.story ?? '')
  const [profession, setProfession] = useState(props.editing?.primaryProfession ?? props.professions[0] ?? '')
  const [busy, setBusy] = useState(false)
  return (
    <form
      className="person-form"
      onSubmit={event => {
        event.preventDefault()
        if (busy || name.trim() === '' || profession === '') return
        setBusy(true)
        props.onSubmit({
          name: name.trim(),
          ...(nickname.trim() === '' ? {} : { nickname: nickname.trim() }),
          ...(age.trim() === '' ? {} : { age: Number(age) }),
          ...(avatarUrl.trim() === '' ? {} : { avatarUrl: avatarUrl.trim() }),
          ...(story.trim() === '' ? {} : { story: story }),
          professions: [profession],
          primaryProfession: profession,
        }).finally(() => setBusy(false))
      }}
    >
      <label>{props.t('nameLabel')}<input value={name} onChange={event => setName(event.target.value)} required /></label>
      <label>{props.t('nicknameLabel')}<input value={nickname} onChange={event => setNickname(event.target.value)} /></label>
      <label>{props.t('ageLabel')}<input type="number" min={0} max={150} value={age} onChange={event => setAge(event.target.value)} /></label>
      <label>{props.t('avatarLabel')}<input type="url" value={avatarUrl} onChange={event => setAvatarUrl(event.target.value)} placeholder="https://" /></label>
      <label>{props.t('storyLabel')}<textarea value={story} onChange={event => setStory(event.target.value)} rows={3} /></label>
      <label>
        {props.t('professionsLabel')}
        <select value={profession} onChange={event => setProfession(event.target.value)}>
          {props.professions.map(id => <option key={id} value={id}>{id}</option>)}
        </select>
      </label>
      <div className="person-form-actions">
        <button type="submit" disabled={busy}>{props.t('saveAction')}</button>
        <button type="button" onClick={props.onCancel}>{props.t('cancelAction')}</button>
      </div>
    </form>
  )
}

/** The panel body: roster, actions, and the form. 面板主体：名册、动作与表单。 */
export function PersonPanel(props: PersonPanelProps) {
  const snapshot = props.usePersons(snapshot => snapshot)
  const t = props.t
  const [editing, setEditing] = useState<PersonView | undefined>(undefined)
  const [creating, setCreating] = useState(false)
  const professions = [...new Set(snapshot.persons.flatMap(person => person.professions))].sort()
  return (
    <div className="person-panel">
      <p className="person-hint">{t('panelHint')}</p>
      {snapshot.status === 'error' && <p className="person-error">{t('loadError')}：{snapshot.error}</p>}
      {snapshot.status === 'ready' && snapshot.persons.length === 0 && !creating && (
        <p className="person-empty">{t('empty')}</p>
      )}
      <ul className="person-list">
        {snapshot.persons.map(person => (
          <li key={person.id} className={person.departedAt !== undefined ? 'person-card person-card-departed' : 'person-card'}>
            <Avatar person={person} />
            <div className="person-card-body">
              <div className="person-card-name">
                <strong>{person.nickname ?? person.name}</strong>
                {person.nickname !== undefined && <span className="person-realname">{person.name}</span>}
                {person.departedAt !== undefined && <span className="person-badge person-badge-departed">{t('departedMark')}</span>}
              </div>
              <div className="person-card-professions">
                {person.professions.map(id => (
                  <span key={id} className={id === person.primaryProfession ? 'person-badge person-badge-primary' : 'person-badge'}>
                    {id === person.primaryProfession ? `${t('primaryBadge')}·${id}` : id}
                  </span>
                ))}
                {person.age !== undefined && <span className="person-age">{person.age}</span>}
              </div>
              {person.story !== undefined && <p className="person-story">{person.story}</p>}
            </div>
            <div className="person-card-actions">
              <button type="button" onClick={() => { setCreating(false); setEditing(person) }}>{t('editAction')}</button>
              {person.departedAt === undefined
                ? <button type="button" onClick={() => { void props.onDepart(person.id) }}>{t('departAction')}</button>
                : <button type="button" onClick={() => { void props.onRestore(person.id) }}>{t('restoreAction')}</button>}
            </div>
          </li>
        ))}
      </ul>
      {creating || editing !== undefined
        ? (
          <PersonForm
            editing={editing}
            professions={professions.length > 0 ? professions : ['standard']}
            t={t}
            onCancel={() => { setCreating(false); setEditing(undefined) }}
            onSubmit={async input => {
              if (editing !== undefined) await props.onUpdate({ id: editing.id, ...input })
              else await props.onCreate(input)
              setCreating(false)
              setEditing(undefined)
            }}
          />
        )
        : (
          <button type="button" className="person-create" onClick={() => { setEditing(undefined); setCreating(true) }}>
            {t('createAction')}
          </button>
        )}
    </div>
  )
}
