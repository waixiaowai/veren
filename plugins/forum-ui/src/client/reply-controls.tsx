/**
 * The things a reader acts with: the two composers and the buttons on a comment.
 *
 * They live apart from the tree because they are the other half of the thread: the
 * tree says what was said, these say what the reader may do about it. Keeping them
 * in one place also keeps the "what may a reader do here" question answerable by
 * reading a single file.
 *
 * 读者能动的东西：两个输入框，以及一条评论上的那些按钮。
 *
 * 它们与树分开住，因为它们是这条楼的另一半：树说说了什么，这些说读者能对它做什么。把它们放在一起，也让「读者在这里能做什么」
 * 这一个问题只需读一个文件就能回答。
 *
 * @module @veren/forum-ui/client/reply-controls
 */

import { useState } from 'react'
import type { ForumKey } from './locales.ts'
import { Button, Field } from './basic.tsx'
import { Icon } from './icons.tsx'
import { canReplyAt, countComments, type ReplyItem, type ThreadState } from './reply-tree.ts'

/**
 * The composer that answers the topic itself.
 * 回答话题本身的输入区。
 * @param props - the draft, its setter, the submit action and the current failure.
 * @returns the element tree.
 */
export function TopComposer(props: {
  readonly draft: string
  readonly submitting: boolean
  readonly errorText: string | undefined
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly onDraft: (value: string) => void
  readonly onSubmit: () => Promise<void>
}) {
  return (
    <div className="forum-reply-form">
      <Field id="forum-reply" label={props.t?.('replyPlaceholder') ?? '写下你的回复'}>
        <textarea
          id="forum-reply"
          className="forum-textarea"
          value={props.draft}
          placeholder={props.t?.('replyPlaceholder') ?? '写下你的回复'}
          onChange={event => props.onDraft(event.target.value)}
          rows={4}
        />
      </Field>
      {props.errorText === undefined ? null : <p className="forum-field-error" role="alert">{props.errorText}</p>}
      <div className="forum-reply-actions">
        <Button loading={props.submitting} onPress={() => { void props.onSubmit() }}>{props.t?.('submitReply') ?? '发表回复'}</Button>
      </div>
    </div>
  )
}

/**
 * Render the composer that answers one comment.
 *
 * The draft survives a refusal: the server's reason appears beside the composer
 * and the words the reader typed are still there.
 *
 * 渲染回答某条评论的输入框。
 *
 * 被拒绝时草稿还在：服务端的理由出现在输入框旁边，读者写下的字也还在。
 *
 * @param props - the comment, the submit action and the close action.
 * @returns the element tree.
 */
export function ReplyComposer(props: {
  readonly node: ReplyItem
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly submitting: boolean
  readonly onSubmit: (body: string, parentId?: string) => Promise<boolean>
  readonly onClose: () => void
}) {
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const fieldId = `forum-reply-${props.node.id}`
  const submit = async (): Promise<void> => {
    if (draft.trim() === '' || busy) return
    setBusy(true)
    try {
      const posted = await props.onSubmit(draft.trim(), props.node.id)
      if (posted) { setDraft(''); props.onClose() }
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="forum-reply-composer">
      <ReplyField
        id={fieldId}
        label={props.t?.('replyToComment') ?? '回复这条评论'}
        draft={draft}
        onDraft={setDraft}
      />
      <div className="forum-reply-actions">
        <Button variant="secondary" onPress={props.onClose}>{props.t?.('cancel') ?? '取消'}</Button>
        <Button loading={busy || props.submitting} onPress={() => { void submit() }}>
          {props.t?.('submitReply') ?? '发表回复'}
        </Button>
      </div>
    </div>
  )
}

/**
 * Render the text field of the inline composer.
 * 渲染行内输入框的文本域。
 * @param props - the field's id, label, value and setter.
 * @returns the element tree.
 */
function ReplyField(props: {
  readonly id: string
  readonly label: string
  readonly draft: string
  readonly onDraft: (value: string) => void
}) {
  return (
    <Field id={props.id} label={props.label}>
      <textarea
        id={props.id}
        className="forum-textarea"
        value={props.draft}
        placeholder={props.label}
        onChange={event => props.onDraft(event.target.value)}
        rows={3}
      />
    </Field>
  )
}

/**
 * Render the actions one comment offers: answer it, open its branch, accept it.
 *
 * The branch is closed by default, so the button says "展开回复" until the reader
 * opens it and then "收起回复" — the label always names what the button will do.
 * A closed branch also states how many replies it hides, so the reader knows there
 * is something to open rather than a dead end.
 *
 * The answer action stops at the forum's own cap; the explanation is on screen
 * rather than in a tooltip, because a disabled control the reader cannot read is
 * a control the reader will try again.
 *
 * 渲染一条评论提供的动作：回答它、展开它的分支、采纳它。
 *
 * 分支默认收起，因此按钮在读者展开它之前说「展开回复」，展开之后说「收起回复」——按钮上的字始终说明它按下会发生什么。
 * 收起的分支还会说明它藏了多少条回复，让读者知道这里有东西可以展开，而不是一条死路。
 *
 * 回答动作停在论坛自己的上限；理由写在屏上而不是提示框里，因为读者读不懂的禁用控件，是读者会再点一次的控件。
 *
 * @param props - the comment, the thread's state and the accept action.
 * @returns the element tree.
 */
export function ReplyTools(props: {
  readonly node: ReplyItem
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly state: ThreadState
  readonly folded: boolean
  readonly onAccept?: ((commentId: string) => Promise<void>) | undefined
}) {
  const node = props.node
  const atCap = !canReplyAt(node.depth)
  const hidden = countComments(node.replies)
  return (
    <div className="forum-reply-tools">
      <button type="button" className="forum-reply-tool" disabled={atCap} onClick={() => props.state.reply(node.id)}>
        <Icon name="reply" size={12} />
        {props.t?.('replyTo') ?? '回复'}
      </button>
      {node.replies.length === 0
        ? null
        : (
          <button type="button" className="forum-reply-tool" onClick={() => props.state.toggle(node.id)}>
            {props.folded ? props.t?.('expandThread') ?? '展开回复' : props.t?.('collapseThread') ?? '收起回复'}
          </button>
        )}
      {props.folded
        ? <span className="forum-reply-limit">{hidden} {props.t?.('replies') ?? '回复'}</span>
        : null}
      {atCap
        ? <span className="forum-reply-limit">{props.t?.('replyDepthLimit') ?? '已到回复的最深层级，不能再回复。'}</span>
        : null}
      <ReplyAccept node={node} onAccept={props.onAccept} t={props.t} />
    </div>
  )
}

/**
 * Render the accept action, which only a first-level answer may carry.
 *
 * The forum's own rule is the same: only a direct answer can be accepted, so a
 * deeper reply never offers the button.
 *
 * 渲染采纳动作，只有第一层的回答才带它。
 *
 * 论坛自己的规则也一样：只有直接的回答能被采纳，因此更深的回复不提供这个按钮。
 *
 * @param props - the comment, the accept action and the translator.
 * @returns the element tree, or nothing.
 */
function ReplyAccept(props: {
  readonly node: ReplyItem
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly onAccept?: ((commentId: string) => Promise<void>) | undefined
}) {
  if (props.onAccept === undefined || props.node.depth !== 1) return null
  return (
    <Button variant="secondary" onPress={() => { void props.onAccept?.(props.node.id) }}>
      {props.t?.('acceptAnswer') ?? '采纳这个答案'}
    </Button>
  )
}
