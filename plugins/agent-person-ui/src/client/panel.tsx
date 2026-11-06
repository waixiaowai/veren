/**
 * The person panel: one observable over the Remote namespace, persons as
 * avatar cards, and the create/edit form in a DSH dialog. Props are derived
 * framework shares (PropsRuntime/InjectFace/PropsLocale); the component holds
 * only view state and never touches ctx.
 *
 * Controls and the dialog are DSH primitives (`Button`, `Input`, `Tag`,
 * `Modal`) so the page inherits the theme's fills, strokes, radii, elevation,
 * mask and focus lifecycle instead of drawing a second control family; only
 * layout classes live in this package's sheets. The Modal owns mask click,
 * Escape, initial focus and focus return, so the form never traps keys itself.
 *
 * Every product-visible string is locale-owned and reaches the component as the
 * `t` seat — the profession select shows a dictionary label while the value it
 * submits stays the model-facing profession id.
 *
 * 人面板：远端命名空间之上的一个可观察对象、头像卡片列表，以及放在 DSH 对话框里的
 * 新建/编辑表单。props 全部是派生框架共享（PropsRuntime/InjectFace/PropsLocale）；
 * 组件只持视图状态，不碰 ctx。
 *
 * 控件与对话框都是 DSH 原语（`Button`、`Input`、`Tag`、`Modal`），页面因此继承主题的
 * 填充、描边、圆角、阴影、遮罩与焦点生命周期，而不是另画一套控件；本包的样式表里只有
 * 布局类。遮罩点击、Escape、初始焦点与焦点归还都归 Modal，表单自己不接管按键。
 *
 * 所有产品可见文案归 locale 所有，经 `t` 座位送达组件——职业下拉显示词典标签，提交的
 * 值仍是面向模型的职业 id。
 */

import { useState } from 'react'
import { Button, Input, Modal, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { NewPersonInput, PersonPatchInput, PersonView } from './remote.ts'
import type { PersonKey } from './locales.ts'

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

/** The panel's translate seat. 面板的翻译座位。 */
type Translate = (key: PersonKey) => string

/**
 * A profession id's display name: the dictionary label when it owns one, the
 * id itself otherwise. Only `standard` has a label today; an unknown preset id
 * stays verbatim because the value is model-facing identity, not copy.
 * 职业 id 的显示名：词典有标签就用标签，否则用 id 本身。今天只有 `standard` 有标签；
 * 未知 preset id 原样显示，因为它是面向模型的身份值，不是文案。
 */
function professionLabel(t: Translate, id: string): string {
  return id === 'standard' ? t('professionStandard') : id
}

/** The avatar: the URL when present, else the initial tile. 头像：有 URL 用 URL，否则首字母瓦片。 */
function Avatar(props: { readonly person: PersonView }): React.JSX.Element {
  if (props.person.avatarUrl !== undefined && props.person.avatarUrl !== '') {
    return <img className="person-avatar" src={props.person.avatarUrl} alt="" loading="lazy" />
  }
  const initial = Array.from(props.person.name.trim())[0]?.toUpperCase() ?? '?'
  return <span className="person-avatar" aria-hidden="true">{initial}</span>
}

/** One labelled text field: the label above the control. 一个带标签的文本字段：标签在上，控件在下。 */
function Field(props: {
  readonly id: string
  readonly label: string
  readonly input: React.JSX.Element
}): React.JSX.Element {
  return (
    <label className="page-field" htmlFor={props.id}>
      <span className="page-field-label">{props.label}</span>
      {props.input}
    </label>
  )
}

/**
 * The create/edit form's fields; empty `editing` means create. Rendered inside
 * the dialog's scrollable body, so the action row belongs to the dialog footer.
 * 新建/编辑表单的字段；`editing` 为空即新建。它渲染在对话框可滚动的正文里，动作行
 * 因此归对话框页脚。
 */
function PersonFields(props: {
  readonly editing: PersonView | undefined
  readonly professions: readonly string[]
  readonly t: Translate
}): React.JSX.Element {
  const [name, setName] = useState(props.editing?.name ?? '')
  const [nickname, setNickname] = useState(props.editing?.nickname ?? '')
  const [age, setAge] = useState(props.editing?.age === undefined ? '' : String(props.editing.age))
  const [avatarUrl, setAvatarUrl] = useState(props.editing?.avatarUrl ?? '')
  const [story, setStory] = useState(props.editing?.story ?? '')
  const [profession, setProfession] = useState(props.editing?.primaryProfession ?? props.professions[0] ?? '')
  const t = props.t
  return (
    <div className="page-form">
      <Field id="person-name" label={t('nameLabel')} input={
        <Input id="person-name" value={name} onChange={event => { setName(event.target.value) }} data-modal-autofocus />
      } />
      <Field id="person-nickname" label={t('nicknameLabel')} input={
        <Input id="person-nickname" value={nickname} onChange={event => { setNickname(event.target.value) }} />
      } />
      <Field id="person-age" label={t('ageLabel')} input={
        <Input id="person-age" type="number" min={0} max={150} value={age} onChange={event => { setAge(event.target.value) }} />
      } />
      <Field id="person-avatar" label={t('avatarLabel')} input={
        <Input id="person-avatar" type="url" value={avatarUrl} placeholder="https://" onChange={event => { setAvatarUrl(event.target.value) }} />
      } />
      <label className="page-field" htmlFor="person-story">
        <span className="page-field-label">{t('storyLabel')}</span>
        <textarea
          id="person-story"
          className="page-field-textarea"
          value={story}
          rows={4}
          onChange={event => { setStory(event.target.value) }}
        />
      </label>
      <label className="page-field" htmlFor="person-profession">
        <span className="page-field-label">{t('professionsLabel')}</span>
        <select
          id="person-profession"
          className="page-field-select"
          value={profession}
          onChange={event => { setProfession(event.target.value) }}
        >
          {props.professions.map(id => <option key={id} value={id}>{professionLabel(t, id)}</option>)}
        </select>
      </label>
    </div>
  )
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

/** The panel body: roster, actions, and the dialog that opens for create/edit. 面板主体：名册、动作，以及新建/编辑时打开的对话框。 */
export function PersonPanel(props: PersonPanelProps) {
  const snapshot = props.usePersons(state => state)
  const [editing, setEditing] = useState<PersonView | undefined>(undefined)
  const [creating, setCreating] = useState(false)
  const [busy, setBusy] = useState(false)
  const t: Translate = props.t
  // 名册已有的职业 ∪ 部署配置的职业：空名册也必须有可选项，否则表单永远提交不了。
  // The roster's professions ∪ the configured ones: even an empty roster needs
  // choices, or the form can never submit its own required field.
  const professions = [...new Set([
    ...snapshot.persons.flatMap(person => person.professions),
    ...snapshot.configuredProfessions,
  ])].sort()
  const open = creating || editing !== undefined
  const close = (): void => { setCreating(false); setEditing(undefined) }
  return (
    <div className="page">
      <div className="page-header">
        <h1 className="page-title">{t('panel')}</h1>
        <Button
          variant="primary"
          disabled={open}
          onClick={() => { setEditing(undefined); setCreating(true) }}
        >
          {t('createAction')}
        </Button>
      </div>
      <p className="page-hint">{t('panelHint')}</p>
      {snapshot.status === 'error' && <p className="page-error">{t('loadError')}：{snapshot.error}</p>}
      {snapshot.status === 'ready' && snapshot.persons.length === 0 && !open && (
        <p className="page-empty">{t('empty')}</p>
      )}
      <ul className="person-list">
        {snapshot.persons.map(person => (
          <PersonCard
            key={person.id}
            person={person}
            t={t}
            onEdit={() => { setCreating(false); setEditing(person) }}
            onDepart={() => { void props.onDepart(person.id) }}
            onRestore={() => { void props.onRestore(person.id) }}
          />
        ))}
      </ul>
      {/* 标题随档位切换：新建与编辑是同一个对话框的两种模式。
          The title follows the mode: create and edit are two modes of one dialog. */}
      <Modal
        open={open}
        title={editing === undefined ? t('createTitle') : t('editAction')}
        closeLabel={t('closeAction')}
        onClose={() => { if (!busy) close() }}
        contentClassName="person-dialog-content"
        footer={(
          <>
            <Button variant="outline" disabled={busy} onClick={close}>{t('cancelAction')}</Button>
            <Button
              variant="primary"
              type="submit"
              form={FORM_ID}
              disabled={busy}
            >
              {t('saveAction')}
            </Button>
          </>
        )}
      >
        <form
          id={FORM_ID}
          onSubmit={event => {
            event.preventDefault()
            if (busy) return
            // 表单自身的校验（姓名必填、职业必选）交给浏览器，字段不合法时这里根本不会跑。
            // The form's own constraints (a name, a profession) are the browser's
            // job; this handler never runs for an invalid field.
            const data = new FormData(event.currentTarget)
            const name = String(data.get('person-name') ?? '').trim()
            const profession = String(data.get('person-profession') ?? '')
            if (name === '' || profession === '') return
            const nickname = String(data.get('person-nickname') ?? '').trim()
            const age = String(data.get('person-age') ?? '').trim()
            const avatarUrl = String(data.get('person-avatar') ?? '').trim()
            const story = String(data.get('person-story') ?? '')
            const input: NewPersonInput = {
              name,
              ...(nickname === '' ? {} : { nickname }),
              ...(age === '' ? {} : { age: Number(age) }),
              ...(avatarUrl === '' ? {} : { avatarUrl }),
              ...(story.trim() === '' ? {} : { story }),
              professions: [profession],
              primaryProfession: profession,
            }
            setBusy(true)
            const write = editing === undefined
              ? props.onCreate(input)
              : props.onUpdate({ id: editing.id, ...input })
            write.then(close, () => undefined).finally(() => { setBusy(false) })
          }}
        >
          <PersonFields
            key={editing?.id ?? 'create'}
            editing={editing}
            professions={professions.length > 0 ? professions : ['standard']}
            t={t}
          />
        </form>
      </Modal>
    </div>
  )
}

/** The dialog form's id, so the footer's submit button can live outside the form. 对话框表单 id：页脚提交按钮因此可以在表单之外。 */
const FORM_ID = 'person-form'
