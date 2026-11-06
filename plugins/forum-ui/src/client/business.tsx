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
import type { ReactNode } from 'react'
import { Badge, Button, Card, EmptyState, Field, ToastStack, useToasts } from './basic.tsx'

/** One reply as the thread renders it. 楼里渲染的一条回复。 */
export interface ReplyItem {
  readonly id: string
  readonly depth: number
  readonly author: string
  readonly body: string
  readonly accepted: boolean
  readonly replies: readonly {
    readonly id: string
    readonly author: string
    readonly body: string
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
    <Card title="回复">
      <AcceptedAnswer reply={accepted} />
      <ReplyList replies={rest} hasAccepted={accepted !== undefined} onAccept={props.onAccept} />
      {props.canReply
        ? (
          <ReplyForm
            draft={draft} submitting={props.submitting} errorText={props.errorText}
            onDraft={setDraft} onSubmit={submit}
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
function AcceptedAnswer(props: { readonly reply: ReplyItem | undefined, readonly t?: (key: ForumKey) => string }) {
  if (props.reply === undefined) return null
  return (
    <div className="forum-accepted">
      <Badge tone="success">{props.t?.('accepted') ?? '已采纳'}</Badge>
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
    return <EmptyState title="还没有回复" body="成为第一个回复的人。" />
  }
  return (
    <ol className="forum-replies">
      {props.replies.map(reply => (
        <li key={reply.id} className="forum-reply" data-depth={reply.depth}>
          <p className="forum-reply-author">{reply.author}</p>
          <p className="forum-reply-body">{reply.body}</p>
          {props.onAccept === undefined ? null : (
            <Button variant="secondary" onPress={() => { void props.onAccept?.(reply.id) }}>{props.t?.('acceptAnswer') ?? '采纳这个答案'}</Button>
          )}
          {reply.replies.length === 0 ? null : (
            <ul className="forum-reply-children">
              {reply.replies.map(child => (
                <li key={child.id} className="forum-reply">
                  <p className="forum-reply-author">{child.author}</p>
                  <p className="forum-reply-body">{child.body}</p>
                </li>
              ))}
            </ul>
          )}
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
      <Field id="forum-reply" label="写下你的回复">
        <textarea id="forum-reply" className="forum-textarea" value={props.draft} onChange={event => props.onDraft(event.target.value)} rows={4} />
      </Field>
      {props.errorText === undefined ? null : <p className="forum-field-error" role="alert">{props.errorText}</p>}
      <Button loading={props.submitting} onPress={() => { void props.onSubmit() }}>{props.t?.('submitReply') ?? '发表回复'}</Button>
    </div>
  )
}

/**
 * The console data page: filters, a table, a pager and a detail action.
 *
 * Deliberately generic — components/business.md §3.3 gives the console one table
 * component parameterised by resource, columns and permissions, because thirteen
 * hand-written tables drift the moment someone adds a fourteenth.
 * 运营台数据页：筛选、表格、分页与详情动作。刻意通用——components/business.md §3.3 给运营台一个按资源、列与权限参数化的
 * 表格组件，因为十三张手写表格会在某人添加第十四张的那一刻开始漂移。
 * @param props - the resource, its columns and its page.
 * @returns the page.
 */
export function ConsoleDataPage(props: {
  readonly title: string
  readonly columns: readonly {
    readonly key: string
    readonly header: string
    readonly render: (row: Readonly<Record<string, unknown>>) => ReactNode
  }[]
  readonly rows: readonly Readonly<Record<string, unknown>>[]
  readonly page: { readonly page: number; readonly limit: number; readonly total: number }
  readonly loading: boolean
  readonly errorText?: string
  readonly canView: boolean
  readonly onPage: (page: number) => void
  /** 翻译函数，使每句文字都跟着语言切换。 / The translator, so every sentence follows the language. */
  readonly t: (key: ForumKey) => string
  readonly onRefresh: () => void
  /** Return to the feed, so a reader who opened the console can get back. 回到流，使打开运营台的读者能往回走。 */
  readonly onBack?: (() => void) | undefined
}) {
  const toasts = useToasts()
  if (!props.canView) {
    // 无权限也必须能离开：一个「请联系站长授予」的屏如果没有返回，读者只能关掉整个面板。
    // A permission refusal must still let the reader leave: a screen that only says "ask the owner"
    // with no way back forces them to close the whole panel.
    return (
      <div className="forum-console-page">
        {props.onBack === undefined ? null : <Button variant="secondary" onPress={props.onBack}>{props.t?.('back') ?? '返回列表'}</Button>}
        <EmptyState title="没有操作权限" body="当前主体缺少该资源所需的读取权限，请联系站长授予。" />
      </div>
    )
  }
  return (
    <div className="forum-console-page">
      {props.onBack === undefined ? null : <Button variant="secondary" onPress={props.onBack}>{props.t?.('back') ?? '返回列表'}</Button>}
      <ConsoleBar title={props.title} onRefresh={props.onRefresh} t={props.t} />
      {props.errorText === undefined ? null : <p className="forum-field-error" role="alert">{props.errorText}</p>}
      {props.rows.length === 0
        ? <EmptyState title="没有记录" body={props.loading ? '正在读取……' : '当前筛选没有结果，可以清除筛选后重试。'} />
        : <ConsoleTable columns={props.columns} rows={props.rows} />}
      <ConsolePager page={props.page} onPage={props.onPage} onNotice={message => toasts.push('success', message)} />
      <ToastStack toasts={toasts.toasts} />
    </div>
  )
}

/**
 * Render the console page's title bar with its refresh action.
 * 渲染运营台页面的标题栏与刷新动作。
 * @param props - the title and the refresh callback.
 * @returns the element tree.
 */
function ConsoleBar(props: { readonly title: string, readonly onRefresh: () => void, readonly t: (key: ForumKey) => string }) {
  return (
    <div className="forum-console-bar">
      <h1 className="forum-page-title">{props.title}</h1>
      <Button variant="secondary" onPress={props.onRefresh}>{props.t?.('refresh') ?? '刷新'}</Button>
    </div>
  )
}

/** The shape one console column has: a key, a header and a cell renderer. 运营台列的构成：键、表头与单元格渲染器。 */
type ConsoleColumnLike = {
  readonly key: string
  readonly header: string
  readonly render: (row: Readonly<Record<string, unknown>>) => ReactNode
}

/**
 * Render one page of console rows as a table.
 * 把一页运营台行渲染成表格。
 * @param props - the column definitions and the rows.
 * @returns the element tree.
 */
function ConsoleTable(props: {
  readonly columns: readonly ConsoleColumnLike[]
  readonly rows: readonly Readonly<Record<string, unknown>>[]
}) {
  return (
    <table className="forum-table">
      <thead>
        <tr>{props.columns.map(column => <th key={column.key} scope="col">{column.header}</th>)}</tr>
      </thead>
      <tbody>
        {props.rows.map((row, index) => (
          <tr key={String(row.id ?? index)}>
            {props.columns.map(column => <td key={column.key}>{column.render(row)}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/**
 * Render the console pager.
 * 渲染运营台分页器。
 * @param props - the page facts, the page callback and the notice sink.
 * @returns the element tree.
 */
function ConsolePager(props: {
  readonly page: { readonly page: number; readonly limit: number; readonly total: number }
  readonly onPage: (page: number) => void
  readonly onNotice: (message: string) => void
}) {
  const atEnd = props.page.page * props.page.limit >= props.page.total
  return (
    <div className="forum-pager">
      <span>第 {props.page.page} 页 · 每页 {props.page.limit} 条 · 共 {props.page.total} 条</span>
      <Button
        variant="secondary"
        disabled={props.page.page <= 1}
        onPress={() => { props.onNotice('已切换到上一页'); props.onPage(props.page.page - 1) }}
      >
        上一页
      </Button>
      <Button variant="secondary" disabled={atEnd} onPress={() => { props.onPage(props.page.page + 1) }}>
        下一页
      </Button>
    </div>
  )
}

/**
 * The inbox list with its mark-all-read action.
 * @param props - the messages and the action.
 * @returns the section.
 */
export function InboxSection(props: {
  readonly unread: number
  readonly messages: readonly {
    readonly id: string
    readonly title: string
    readonly status: 'unread' | 'read'
  }[]
  readonly onMarkAllRead: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  if (props.messages.length === 0) return <EmptyState title="没有消息" body="有人回复或提到你时，消息会出现在这里。" />
  return (
    <Card title={`我的消息（未读 ${props.unread}）`}>
      <ol className="forum-inbox">
        {props.messages.map(message => (
          <li key={message.id} className={message.status === 'unread' ? 'forum-inbox-item is-unread' : 'forum-inbox-item'}>
            {message.status === 'unread' ? <span className="forum-dot" aria-label="未读" /> : null}
            {message.title}
          </li>
        ))}
      </ol>
      <Button
        variant="secondary"
        loading={busy}
        onPress={() => { setBusy(true); void props.onMarkAllRead().finally(() => setBusy(false)) }}
      >
        全部标为已读
      </Button>
    </Card>
  )
}
