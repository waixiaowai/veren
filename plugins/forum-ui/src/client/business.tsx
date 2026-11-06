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
import { Button, Card, EmptyState } from './basic.tsx'
import { Chip } from './display.tsx'
import { Icon } from './icons.tsx'
import { countComments, type ReplyItem, type ThreadState } from './reply-tree.ts'
import { AcceptedAnswer, ReplyHead, ReplyTree, useThreadState } from './reply-thread.tsx'
import { TopComposer } from './reply-controls.tsx'

/**
 * The reply tree with its input, its acceptance marks and its states.
 *
 * The accepted answer is *lifted out of the list and pinned above it* rather than
 * left in order, because discuss.md §2 puts the answered question's solution first —
 * a reader who has to scroll to find the answer has not been answered.
 *
 * The tree itself is recursive: a reply may be answered again, so the section hands
 * the whole thread to `reply-thread.tsx` rather than drawing two levels by hand.
 * 回复树及其输入框、采纳标记与各状态。被采纳的答案**从列表里提出来、钉在列表之上**而不是留在原顺序，因为 discuss.md §2
 * 把已解决问答的答案放在最前——让读的人自己滚下去找答案，等于没有回答。
 *
 * 树本身是递归的：一条回复还可以再被回答，因此本节把整条楼交给 `reply-thread.tsx`，而不是亲手画两层。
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
  readonly onSubmit: (body: string, parentId?: string) => Promise<boolean>
  readonly onAccept?: ((commentId: string) => Promise<void>) | undefined
}) {
  const draft = useTopicDraft(props)
  const state = useThreadState()
  return (
    <Card>
      <ReplyHead count={countComments(props.replies)} t={props.t} />
      <ReplyStack
        replies={props.replies}
        t={props.t}
        state={state}
        submitting={props.submitting}
        onSubmit={props.onSubmit}
        onAccept={props.onAccept}
      />
      {props.canReply
        ? (
          <TopComposer
            draft={draft.draft}
            submitting={props.submitting}
            errorText={props.errorText}
            onDraft={draft.setDraft}
            onSubmit={draft.submit}
            t={props.t}
          />
        )
        : <p className="forum-reply-blocked">{props.t?.('loginToReply') ?? '登录后即可回复。'}</p>}
    </Card>
  )
}

/**
 * Hold the draft of the composer that answers the topic itself.
 *
 * The draft survives a refusal: a reply the server turned down leaves the words the
 * reader typed in place.
 *
 * 持有「回答话题本身」那个输入框的草稿。
 *
 * 草稿在被拒绝时仍在：一条被服务端驳回的回复，读者写下的字还留在原地。
 *
 * @param props - the section's submit action and its busy flag.
 * @returns the draft, its setter and the submit action.
 */
function useTopicDraft(props: {
  readonly submitting: boolean
  readonly onSubmit: (body: string, parentId?: string) => Promise<boolean>
}) {
  const [draft, setDraft] = useState('')
  const submit = async (): Promise<void> => {
    if (draft.trim() === '' || props.submitting) return
    const posted = await props.onSubmit(draft.trim())
    if (posted) setDraft('')
  }
  return { draft, setDraft, submit }
}

/**
 * The stack of comments: the accepted answer above the rest.
 * 评论的那一叠：被采纳的答案在其余之上。
 * @param props - the thread and the thread's state.
 * @returns the element tree.
 */
function ReplyStack(props: {
  readonly replies: readonly ReplyItem[]
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly state: ThreadState
  readonly submitting: boolean
  readonly onSubmit: (body: string, parentId?: string) => Promise<boolean>
  readonly onAccept?: ((commentId: string) => Promise<void>) | undefined
}) {
  const accepted = props.replies.find(reply => reply.accepted)
  const rest = props.replies.filter(reply => !reply.accepted)
  return (
    <>
      <AcceptedAnswer reply={accepted} t={props.t} />
      <ReplyList
        replies={rest}
        hasAccepted={accepted !== undefined}
        t={props.t}
        state={props.state}
        submitting={props.submitting}
        onSubmit={props.onSubmit}
        onAccept={props.onAccept}
      />
    </>
  )
}

/**
 * Render the thread below the accepted answer, or the empty state.
 * 渲染被采纳答案之下的楼，或空状态。
 * @param props - the comments, whether one was accepted, and the thread's actions.
 * @returns the element tree.
 */
function ReplyList(props: {
  /** 翻译函数。 / The translator. */
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly replies: readonly ReplyItem[]
  readonly hasAccepted: boolean
  readonly state: ThreadState
  readonly submitting: boolean
  readonly onSubmit: (body: string, parentId?: string) => Promise<boolean>
  readonly onAccept?: ((commentId: string) => Promise<void>) | undefined
}) {
  if (props.replies.length === 0 && !props.hasAccepted) {
    return <EmptyState title={props.t?.('noReplies') ?? '还没有回复'} body={props.t?.('noRepliesBody') ?? '成为第一个回复的人。'} />
  }
  return (
    <ReplyTree
      nodes={props.replies}
      t={props.t}
      state={props.state}
      submitting={props.submitting}
      onSubmit={props.onSubmit}
      onAccept={props.onAccept}
    />
  )
}

/**
 * The inbox list with its mark-all-read action.
 * 渲染收件箱列表，带全部已读动作。
 * @param props - the messages and the action.
 * @returns the section.
 */
export function InboxSection(props: {
  /** 翻译函数，使每句文字都跟着语言切换。 / The translator, so every sentence follows the language. */
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly unread: number
  readonly messages: readonly {
    readonly id: string
    readonly title: string
    readonly status: 'unread' | 'read'
  }[]
  readonly onMarkAllRead: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  if (props.messages.length === 0) {
    return (
      <EmptyState
        title={props.t?.('emptyMessagesTitle') ?? '没有消息'}
        body={props.t?.('emptyMessagesBody') ?? '有人回复或提到你时，消息会出现在这里。'}
      />
    )
  }
  return (
    <Card>
      <InboxHead
        unread={props.unread}
        busy={busy}
        t={props.t}
        onMarkAllRead={() => { setBusy(true); void props.onMarkAllRead().finally(() => setBusy(false)) }}
      />
      <ol className="forum-inbox">
        {props.messages.map(message => (
          <InboxMessage key={message.id} message={message} t={props.t} />
        ))}
      </ol>
    </Card>
  )
}

/**
 * The inbox's head: the unread count and the mark-all action.
 * 收件箱的头：未读数与全部已读动作。
 * @param props - the count, the busy flag, the translator and the action.
 * @returns the element tree.
 */
function InboxHead(props: {
  readonly unread: number
  readonly busy: boolean
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly onMarkAllRead: () => void
}) {
  return (
    <div className="forum-inbox-head">
      {/* 未读数与「全部标为已读」同在一行：卡片标题若再写「我的消息（未读 N）」会与页面标题重复。 */}
      {/* Unread count and the mark-all action share one row: a card titled "Messages (N unread)" would
          repeat the page title directly above it. */}
      <span className="forum-inbox-count">
        <span className={`forum-inbox-dot${props.unread > 0 ? ' is-on' : ''}`} aria-hidden="true" />
        {props.t?.('unread') ?? '未读'} {props.unread}
      </span>
      <Button
        variant="secondary"
        loading={props.busy}
        disabled={props.unread === 0}
        onPress={() => { props.onMarkAllRead() }}
      >
        {props.t?.('markAllRead') ?? '全部标为已读'}
      </Button>
    </div>
  )
}

/**
 * Render one message row.
 * 渲染一行站内信。
 * @param props - the message and the translator.
 * @returns the element tree.
 */
function InboxMessage(props: {
  readonly message: { readonly id: string, readonly title: string, readonly status: 'unread' | 'read' }
  readonly t?: ((key: ForumKey) => string) | undefined
}) {
  const message = props.message
  return (
    <li className={message.status === 'unread' ? 'forum-inbox-item is-unread' : 'forum-inbox-item'}>
      <span className="forum-inbox-icon" aria-hidden="true"><Icon name="mail" size={16} /></span>
      <span className="forum-inbox-title">{message.title}</span>
      {message.status === 'unread'
        ? <Chip tone="primary">{props.t?.('unread') ?? '未读'}</Chip>
        : <Chip tone="neutral">{props.t?.('read') ?? '已读'}</Chip>}
    </li>
  )
}
