/**
 * The person form: controlled fields, and the one place its DOM becomes a typed input.
 *
 * The form is rendered inside the dialog's scrollable body, so the action row
 * belongs to the dialog footer, not here. Field labels and values are split on
 * purpose: the profession select shows a dictionary label while the value it
 * submits stays the model-facing profession id.
 *
 * 人表单：受控字段，以及它的 DOM 变成类型化输入的唯一位置。
 *
 * 表单渲染在对话框可滚动的正文里，因此动作行归对话框页脚而不在这里。标签与值刻意分开：职业下拉显示词典标签，
 * 而它提交的值仍是面向模型的职业 id。
 *
 * @module @veren/agent-person-ui/client/person-form
 */

import { useState } from 'react'
import { Input } from '@deepseek-ai/dsh-client-ui-primitives'
import type { NewPersonInput, PersonView } from './remote.ts'
import { professionLabel, type Translate } from './person-labels.ts'

/** The dialog form's id, so the footer's submit button can live outside the form. 对话框表单 id：页脚提交按钮因此可以在表单之外。 */
export const FORM_ID = 'person-form'

/** The controlled text values of the person form; age is a string until submit. 人表单的受控文本值；年龄在提交前是字符串。 */
interface PersonFormValues {
  readonly name: string
  readonly nickname: string
  readonly age: string
  readonly avatarUrl: string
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

/** The identity fields: name, nickname, age and avatar URL. 身份字段：姓名、昵称、年龄与头像地址。 */
function PersonIdentityFields(props: {
  readonly values: PersonFormValues
  readonly onChange: (patch: Partial<PersonFormValues>) => void
  readonly t: Translate
}): React.JSX.Element {
  const { values, onChange, t } = props
  return (
    <>
      <Field id="person-name" label={t('nameLabel')} input={
        <Input id="person-name" value={values.name} onChange={event => { onChange({ name: event.target.value }) }} data-modal-autofocus />
      } />
      <Field id="person-nickname" label={t('nicknameLabel')} input={
        <Input id="person-nickname" value={values.nickname} onChange={event => { onChange({ nickname: event.target.value }) }} />
      } />
      <Field id="person-age" label={t('ageLabel')} input={
        <Input id="person-age" type="number" min={0} max={150} value={values.age} onChange={event => { onChange({ age: event.target.value }) }} />
      } />
      <Field id="person-avatar" label={t('avatarLabel')} input={
        <Input id="person-avatar" type="url" value={values.avatarUrl} placeholder="https://" onChange={event => { onChange({ avatarUrl: event.target.value }) }} />
      } />
    </>
  )
}

/** The story textarea, kept apart so the form reads as fields. 故事文本框，单独成组件，使表单读起来是字段。 */
function PersonStoryField(props: {
  readonly value: string
  readonly onChange: (value: string) => void
  readonly t: Translate
}): React.JSX.Element {
  return (
    <label className="page-field" htmlFor="person-story">
      <span className="page-field-label">{props.t('storyLabel')}</span>
      <textarea
        id="person-story"
        className="page-field-textarea"
        value={props.value}
        rows={4}
        onChange={event => { props.onChange(event.target.value) }}
      />
    </label>
  )
}

/** The profession select: dictionary labels, model-facing profession ids as values. 职业选择：显示词典标签，值仍是职业 id。 */
function PersonProfessionField(props: {
  readonly value: string
  readonly professions: readonly string[]
  readonly onChange: (value: string) => void
  readonly t: Translate
}): React.JSX.Element {
  const { value, professions, onChange, t } = props
  return (
    <label className="page-field" htmlFor="person-profession">
      <span className="page-field-label">{t('professionsLabel')}</span>
      <select
        id="person-profession"
        className="page-field-select"
        value={value}
        onChange={event => { onChange(event.target.value) }}
      >
        {professions.map(id => <option key={id} value={id}>{professionLabel(t, id)}</option>)}
      </select>
    </label>
  )
}

/**
 * The create/edit form's fields; empty `editing` means create.
 * 新建/编辑表单的字段；`editing` 为空即新建。
 */
export function PersonFields(props: {
  readonly editing: PersonView | undefined
  readonly professions: readonly string[]
  readonly t: Translate
}): React.JSX.Element {
  const [values, setValues] = useState<PersonFormValues>({
    name: props.editing?.name ?? '',
    nickname: props.editing?.nickname ?? '',
    age: props.editing?.age === undefined ? '' : String(props.editing.age),
    avatarUrl: props.editing?.avatarUrl ?? '',
  })
  const [story, setStory] = useState(props.editing?.story ?? '')
  const [profession, setProfession] = useState(props.editing?.primaryProfession ?? props.professions[0] ?? '')
  const t = props.t
  return (
    <div className="page-form">
      <PersonIdentityFields values={values} onChange={patch => { setValues(current => ({ ...current, ...patch })) }} t={t} />
      <PersonStoryField value={story} onChange={setStory} t={t} />
      <PersonProfessionField value={profession} professions={props.professions} onChange={setProfession} t={t} />
    </div>
  )
}

/**
 * Read the form into the create/update input, or `undefined` when a required
 * field is empty.
 *
 * The browser has already applied the form's own constraints; this is the one
 * place the DOM form becomes a typed input.
 * 把表单读成新建/更新输入；必填字段为空时答 `undefined`。
 *
 * 浏览器已经施加过表单自身的约束；这是 DOM 表单变成类型化输入的唯一位置。
 * @param form - the submitted form element.
 * @returns the input, or `undefined`.
 */
export function personInputOf(form: HTMLFormElement): NewPersonInput | undefined {
  const data = new FormData(form)
  const name = String(data.get('person-name') ?? '').trim()
  const profession = String(data.get('person-profession') ?? '')
  if (name === '' || profession === '') return undefined
  const nickname = String(data.get('person-nickname') ?? '').trim()
  const age = String(data.get('person-age') ?? '').trim()
  const avatarUrl = String(data.get('person-avatar') ?? '').trim()
  const story = String(data.get('person-story') ?? '')
  return {
    name,
    ...(nickname === '' ? {} : { nickname }),
    ...(age === '' ? {} : { age: Number(age) }),
    ...(avatarUrl === '' ? {} : { avatarUrl }),
    ...(story.trim() === '' ? {} : { story }),
    professions: [profession],
    primaryProfession: profession,
  }
}
