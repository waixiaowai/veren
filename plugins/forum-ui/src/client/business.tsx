/**
 * The business layer: components that bind a capability and own its states.
 *
 * components/business.md asks three things of each of these — which endpoints it
 * uses, how it maps fields, and how it handles repeated actions and races. All three
 * are answered at the call site here: the component takes a callback whose shape says
 * which operation it performs, and every submit disables while in flight so a double
 * click cannot become a double post.
 *
 * 业务层：绑定一项能力并拥有其状态的组件。
 *
 * components/business.md 对每个组件问三件事——用哪些端点、字段如何映射、如何处理重复操作与竞态。三者都在这里就地回答：
 * 组件接收一个回调，其形状即说明执行哪种操作；每次提交在途中即禁用，因此双击不会变成双发。
 *
 * @module @veren/forum-ui/client/business
 */

import { useState } from 'react'
import type { ForumKey } from './locales.ts'
import { Button, Card, EmptyState, Field } from './basic.tsx'
import { Avatar, Chip } from './display.tsx'
import { Icon } from './icons.tsx'
import { absoluteTimeOf, isoTimeOf, relativeTimeLabel, relativeTimeOf, TIME_FALLBACK } from './time.ts'

/** One reply as the thread renders it. 楼里渲染的一条回复。 */
export interface ReplyItem {
  readonly id: string
  readonly depth: number
  readonly author: string
  readonly body: string
  readonly createdAt: number
  readonly accepted: boolean
  readonly replies: readonly {
    readonly id: string
    readonly author: string
    readonly body: string
    readonly createdAt: number
  }[]
}

/**
 * The reply tree with its input, its acceptance marks and its states.
 *
 * The accepted answer is *lifted out of the list and pinned above it* rather than
 * left in order, because discuss.md §2 puts the answered question's solution first —
 * a reader who has to scroll to find the answer has not been answered.
 * 回复树及其输入框、采纳标记与各状态。被采纳的答案**从列表里提出来、钉在列表之上**而不是留在原顺序，因为 discuss.md §2
 * 把已解决问答的答案放在最前——让读的人自己滚下去找答案，等于没有回答。
 * @param props - the tree, the permission to reply and the submit callback.
 * @returns the section.
 */
export function ReplySection(props: {
  /** 翻译函数。 / The translator. */
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly replies: readonly ReplyItem[]
  readonly canReply: boolean
  readonly submitting: boolean
  readonly errorText?: string
  readonly onSubmit: (body: string) => Promise<void>
  readonly onAccept?: ((commentId: string) => Promise<void>) | undefined
}) {
  const [draft, setDraft] = useState('')
  const accepted = props.replies.find(reply => reply.accepted)
  const rest = props.replies.filter(reply => !reply.accepted)

  const submit = async (): Promise<void> => {
    if (draft.trim() === '' || props.submitting) return
    await props.onSubmit(draft.trim())
    setDraft('')
  }

  return (
    <Card>
      <div className="forum-reply-head">
        <h2 className="forum-reply-title">
          <Icon name="reply" size={18} />
          {props.t?.('replies') ?? '回复'}
          <span className="forum-reply-count">{props.replies.length}</span>
        </h2>
      </div>
      <AcceptedAnswer reply={accepted} t={props.t} />
      <ReplyList replies={rest} hasAccepted={accepted !== undefined} onAccept={props.onAccept} t={props.t} />
      {props.canReply
        ? (
          <ReplyForm
            draft={draft} submitting={props.submitting} errorText={props.errorText}
            onDraft={setDraft} onSubmit={submit} t={props.t}
          />
        )
        : <p className="forum-reply-blocked">{props.t?.('loginToReply') ?? '登录后即可回复。'}</p>}
    </Card>
  )
}

/**
 * Render the accepted answer above the rest, so the settled one reads first.
 * 把被采纳的答案渲染在其余之上，使已定论的那条先被读到。
 * @param props - the accepted reply, if any.
 * @returns the element tree.
 */
function AcceptedAnswer(props: { readonly reply: ReplyItem | undefined, readonly t?: ((key: ForumKey) => string) | undefined }) {
  if (props.reply === undefined) return null
  return (
    <div className="forum-accepted">
      <Chip tone="success" icon="check">{props.t?.('accepted') ?? '已采纳'}</Chip>
      <p className="forum-accepted-author">{props.reply.author}</p>
      <p className="forum-accepted-body">{props.reply.body}</p>
    </div>
  )
}

/**
 * Render the replies below the accepted answer, or the empty state.
 * 渲染被采纳答案之下的回复，或空状态。
 * @param props - the replies, whether one was accepted, and the accept action.
 * @returns the element tree.
 */
function ReplyList(props: {
  /** 翻译函数。 / The translator. */
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly replies: readonly ReplyItem[]
  readonly hasAccepted: boolean
  readonly onAccept: ((commentId: string) => Promise<void>) | undefined
}) {
  if (props.replies.length === 0 && !props.hasAccepted) {
    return <EmptyState title={props.t?.('noReplies') ?? '还没有回复'} body="成为第一个回复的人。" />
  }
  return (
    <ol className="forum-replies">
      {props.replies.map(reply => (
        <li key={reply.id} className="forum-reply" data-depth={reply.depth}>
          <Avatar name={reply.author} size="sm" />
          <div className="forum-reply-main">
            <div className="forum-reply-meta">
              <span className="forum-reply-author">{reply.author}</span>
              <time className="forum-reply-time" dateTime={isoTimeOf(reply.createdAt)} title={absoluteTimeOf(reply.createdAt)}>
                {relativeTimeLabel(relativeTimeOf(reply.createdAt, Date.now()), key => props.t?.(key) ?? TIME_FALLBACK[key])}
              </time>
            </div>
            <p className="forum-reply-body">{reply.body}</p>
            {props.onAccept === undefined ? null : (
              <Button variant="secondary" onPress={() => { void props.onAccept?.(reply.id) }}>{props.t?.('acceptAnswer') ?? '采纳这个答案'}</Button>
            )}
            {reply.replies.length === 0 ? null : (
              <ul className="forum-reply-children">
                {reply.replies.map(child => (
                  <li key={child.id} className="forum-reply is-child">
                    <Avatar name={child.author} size="sm" />
                    <div className="forum-reply-main">
                      <div className="forum-reply-meta">
                        <span className="forum-reply-author">{child.author}</span>
                        <time className="forum-reply-time" dateTime={isoTimeOf(child.createdAt)} title={absoluteTimeOf(child.createdAt)}>
                          {relativeTimeLabel(relativeTimeOf(child.createdAt, Date.now()), key => props.t?.(key) ?? TIME_FALLBACK[key])}
                        </time>
                      </div>
                      <p className="forum-reply-body">{child.body}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </li>
      ))}
    </ol>
  )
}

/**
 * Render the reply composer.
 * 渲染回复输入区。
 * @param props - the draft, its setter, the submit action and the current failure.
 * @returns the element tree.
 */
function ReplyForm(props: {
  readonly draft: string
  readonly submitting: boolean
  readonly errorText: string | undefined
  /** 翻译函数，使每句文字都跟着语言切换。 / The translator, so every sentence follows the language. */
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
