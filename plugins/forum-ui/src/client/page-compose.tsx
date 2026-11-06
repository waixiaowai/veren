/**
 * The compose page's parts: the draft form and its validation.
 *
 * The form is deliberately small — kind, board, title, body, tags — because the
 * site's own gate refuses the rest (rate limits, forbidden words, the review queue);
 * duplicating those rules client-side would make two laws that drift apart.
 *
 * 发布页的零件：草稿表单与它的校验。
 *
 * 表单刻意精简——类型、板块、标题、正文、标签——因为站点自己的闸门会拦下其余的事（频控、违禁词、审核队列）；把这些规则
 * 再抄一份到客户端，只会得到两部会各自漂移的法律。
 *
 * @module @veren/forum-ui/client/page-compose
 */

import type { FormEvent } from 'react'
import type { ForumKey } from './locales.ts'
import { Button, Field } from './basic.tsx'
import { Chip } from './display.tsx'
import type { ApiCategory } from './api.ts'
import type { TopicDraft } from './api-actions.ts'

/** One blank draft: a discussion in the first board. 一份空白草稿：落在第一个板块的讨论帖。 */
export const INITIAL_DRAFT: ComposeDraft = {
  kind: 'topic',
  categoryId: '',
  title: '',
  content: '',
  tags: '',
  attachments: [],
}

/** What the compose form holds while the reader types. 读者输入期间表单持有的内容。 */
export interface ComposeDraft {
  readonly kind: 'topic' | 'tweet' | 'qa'
  readonly categoryId: string
  readonly title: string
  readonly content: string
  /** The tags as the reader typed them: comma or space separated. 读者输入的标签：逗号或空格分隔。 */
  readonly tags: string
  /** The attachments chosen for this post. 这条帖子选中的附件。 */
  readonly attachments: readonly { readonly fileName: string, readonly contentType: string, readonly base64: string, readonly attachmentId?: string }[]
}

/**
 * The reasons one draft cannot be published yet, in display order.
 * 一份草稿还不能发布的原因，按展示顺序。
 * @param draft - what the reader typed.
 * @param t - the translator.
 * @returns the problems; empty means the draft may go.
 */
export function draftProblems(draft: ComposeDraft, t?: ((key: ForumKey) => string) | undefined): readonly string[] {
  const problems: string[] = []
  if (draft.title.trim().length < 3) problems.push(t?.('titleTooShort') ?? '标题至少需要 3 个字。')
  if (draft.content.trim().length < 5) problems.push(t?.('contentTooShort') ?? '正文至少需要 5 个字。')
  if (draft.categoryId === '') problems.push(t?.('categoryRequired') ?? '请选择一个板块。')
  return problems
}

/**
 * Fold the form's draft into the request the publish action takes.
 *
 * The tags are the one field the reader types loosely — comma or space separated —
 * so they are split here rather than on the wire, and the empty ones are dropped.
 *
 * 把表单草稿折成发布动作接收的请求。
 *
 * 标签是读者唯一写得松散的字段——逗号或空格分隔——因此在这里拆开而不是丢到网络上，并且空的那个被丢掉。
 *
 * @param draft - what the reader typed.
 * @returns the draft the publish action posts.
 */
export function draftRequestOf(draft: ComposeDraft): TopicDraft {
  return {
    kind: draft.kind,
    categoryId: draft.categoryId,
    title: draft.title.trim(),
    content: draft.content,
    tags: draft.tags.split(/[,，\s]+/u).map(tag => tag.trim()).filter(tag => tag !== ''),
  }
}

/**
 * The compose form: what kind of post, where it lands, and what it says.
 * 发布表单：发什么类型的帖子、落在哪个板块、说什么。
 * @param props - the draft, the boards, the problems and the actions.
 * @returns the element tree.
 */
export function ComposeForm(props: {
  readonly draft: ComposeDraft
  readonly categories: readonly ApiCategory[]
  readonly problems: readonly string[]
  readonly busy: boolean
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly onDraft: (draft: ComposeDraft) => void
  readonly onSubmit: () => void
  readonly onCancel: () => void
}) {
  const set = (patch: Partial<ComposeDraft>): void => props.onDraft({ ...props.draft, ...patch })
  const submit = (event: FormEvent): void => { event.preventDefault(); props.onSubmit() }
  return (
    <form className="forum-compose" onSubmit={submit}>
      <ComposeKind draft={props.draft} t={props.t} set={set} />
      <ComposeTarget draft={props.draft} categories={props.categories} t={props.t} set={set} />
      <ComposeBody draft={props.draft} t={props.t} set={set} />
      <ComposeTags draft={props.draft} t={props.t} set={set} />
      <ComposeAttachments draft={props.draft} busy={props.busy} t={props.t} set={set} />
      <ComposeProblems problems={props.problems} />
      <div className="forum-compose-actions">
        <Button variant="secondary" onPress={props.onCancel}>{props.t?.('cancel') ?? '取消'}</Button>
        <Button loading={props.busy} onPress={props.onSubmit}>{props.t?.('publish') ?? '发布'}</Button>
      </div>
    </form>
  )
}

/**
 * 选附件：从本机挑文件，立即上传，列出已上传的。
 * Choose attachments: pick files from the machine, upload at once, list what is up.
 * @param props - the draft, the busy flag, the translator and the setter.
 * @returns the element tree.
 */
function ComposeAttachments(props: {
  readonly draft: ComposeDraft
  readonly busy: boolean
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly set: (patch: Partial<ComposeDraft>) => void
}) {
  const pick = async (files: FileList | null): Promise<void> => {
    if (files === null || files.length === 0) return
    const picked = await Promise.all([...files].map(readFileBase64))
    props.set({ attachments: [...props.draft.attachments, ...picked] })
  }
  return (
    <Field id="forum-compose-attachments" label={props.t?.('attachmentsLabel') ?? '附件'}>
      <input
        id="forum-compose-attachments"
        className="forum-input"
        type="file"
        multiple
        disabled={props.busy}
        onChange={event => { void pick(event.target.files).then(() => { event.target.value = '' }) }}
      />
      <AttachmentList files={props.draft.attachments} t={props.t} set={props.set} />
    </Field>
  )
}

/**
 * 列出已选中的附件：上传中的与已上传的，并可以删掉其中一条。
 * List the chosen attachments: the ones still uploading and the ones already up, each
 * removable.
 * @param props - the files, the translator and the setter.
 * @returns the element tree.
 */
function AttachmentList(props: {
  readonly files: readonly ComposeDraft['attachments'][number][]
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly set: (patch: Partial<ComposeDraft>) => void
}) {
  if (props.files.length === 0) return null
  return (
    <ul className="forum-compose-files">
      {props.files.map(file => (
        <li key={file.fileName} className="forum-compose-file">
          {file.attachmentId === undefined
            ? <Chip tone="warning">{props.t?.('uploading') ?? '上传中…'}</Chip>
            : <Chip tone="success">{props.t?.('uploaded') ?? '已上传'}</Chip>}
          <span className="forum-compose-file-name">{file.fileName}</span>
          <button
            type="button"
            className="forum-reply-tool"
            onClick={() => props.set({ attachments: props.files.filter(other => other !== file) })}
          >
            {props.t?.('delete') ?? '删除'}
          </button>
        </li>
      ))}
    </ul>
  )
}

/**
 * Read one file into the shape the upload route takes.
 * 把一个文件读成上传路由接收的形状。
 * @param file - the file the reader chose.
 * @returns the name, type and base64 bytes.
 */
async function readFileBase64(file: File): Promise<{ readonly fileName: string, readonly contentType: string, readonly base64: string }> {
  const buffer = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  for (const byte of buffer) binary += String.fromCharCode(byte)
  return { fileName: file.name, contentType: file.type || 'application/octet-stream', base64: btoa(binary) }
}

/**
 * 选类型：讨论、问答还是动态。
 * Choose the kind: a discussion, a question or a tweet.
 * @param props - the draft, the translator and the setter.
 * @returns the element tree.
 */
function ComposeKind(props: {
  readonly draft: ComposeDraft
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly set: (patch: Partial<ComposeDraft>) => void
}) {
  return (
    <Field id="forum-compose-kind" label={props.t?.('postKind') ?? '类型'}>
      <div className="forum-segmented" role="radiogroup" aria-label={props.t?.('postKind') ?? '类型'}>
        <ComposeKindButton draft={props.draft} value="topic" t={props.t} set={props.set} />
        <ComposeKindButton draft={props.draft} value="qa" t={props.t} set={props.set} />
        <ComposeKindButton draft={props.draft} value="tweet" t={props.t} set={props.set} />
      </div>
    </Field>
  )
}

/**
 * 选板块：这条帖子落在哪个分类下。
 * Choose the board: which category this post belongs to.
 * @param props - the draft, the boards, the translator and the setter.
 * @returns the element tree.
 */
function ComposeTarget(props: {
  readonly draft: ComposeDraft
  readonly categories: readonly ApiCategory[]
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly set: (patch: Partial<ComposeDraft>) => void
}) {
  return (
    <Field id="forum-compose-category" label={props.t?.('categories') ?? '板块'}>
      <select
        id="forum-compose-category"
        className="forum-input"
        value={props.draft.categoryId}
        onChange={event => props.set({ categoryId: event.target.value })}
      >
        <option value="">{props.t?.('chooseCategory') ?? '选择板块…'}</option>
        {props.categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
      </select>
    </Field>
  )
}

/**
 * 写标题与正文。
 * Write the title and the body.
 * @param props - the draft, the translator and the setter.
 * @returns the element tree.
 */
function ComposeBody(props: {
  readonly draft: ComposeDraft
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly set: (patch: Partial<ComposeDraft>) => void
}) {
  return (
    <>
      <Field id="forum-compose-title" label={props.t?.('titleLabel') ?? '标题'}>
        <input
          id="forum-compose-title"
          className="forum-input"
          value={props.draft.title}
          maxLength={80}
          placeholder={props.t?.('titlePlaceholder') ?? '用一句话说清这条帖子'}
          onChange={event => props.set({ title: event.target.value })}
        />
      </Field>
      <Field id="forum-compose-content" label={props.t?.('contentLabel') ?? '正文'}>
        <textarea
          id="forum-compose-content"
          className="forum-textarea"
          value={props.draft.content}
          rows={10}
          placeholder={props.t?.('contentPlaceholder') ?? '把背景、问题和你的想法写在这里。'}
          onChange={event => props.set({ content: event.target.value })}
        />
      </Field>
    </>
  )
}

/**
 * 写标签。
 * Write the tags.
 * @param props - the draft, the translator and the setter.
 * @returns the element tree.
 */
function ComposeTags(props: {
  readonly draft: ComposeDraft
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly set: (patch: Partial<ComposeDraft>) => void
}) {
  return (
    <Field id="forum-compose-tags" label={props.t?.('tagsLabel') ?? '标签'}>
      <input
        id="forum-compose-tags"
        className="forum-input"
        value={props.draft.tags}
        placeholder={props.t?.('tagsPlaceholder') ?? '用逗号分隔，如：附件, 配置'}
        onChange={event => props.set({ tags: event.target.value })}
      />
    </Field>
  )
}

/**
 * 把还没填好的地方说出来。
 * Say what is still missing.
 * @param props - the problems the draft has.
 * @returns the element tree.
 */
function ComposeProblems(props: { readonly problems: readonly string[] }) {
  if (props.problems.length === 0) return null
  return (
    <ul className="forum-compose-problems" role="alert">
      {props.problems.map(problem => <li key={problem}>{problem}</li>)}
    </ul>
  )
}

/**
 * One kind button of the segmented control.
 * 分段控件里的一个类型按钮。
 * @param props - the draft, this button's value and the setter.
 * @returns the element tree.
 */
function ComposeKindButton(props: {
  readonly draft: ComposeDraft
  readonly value: ComposeDraft['kind']
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly set: (patch: Partial<ComposeDraft>) => void
}) {
  const label = props.value === 'qa' ? props.t?.('kindQa') ?? '问答' : props.value === 'tweet' ? props.t?.('kindTweet') ?? '动态' : props.t?.('kindTopic') ?? '讨论'
  return (
    <button
      type="button"
      role="radio"
      aria-checked={props.draft.kind === props.value}
      className={props.draft.kind === props.value ? 'forum-segment is-active' : 'forum-segment'}
      onClick={() => props.set({ kind: props.value })}
    >
      {label}
    </button>
  )
}
