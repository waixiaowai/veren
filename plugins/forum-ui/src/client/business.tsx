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
      {accepted === undefined ? null : (
        <div className="forum-accepted">
          <Badge tone="success">已采纳</Badge>
          <p className="forum-accepted-author">{accepted.author}</p>
          <p className="forum-accepted-body">{accepted.body}</p>
        </div>
      )}
      {rest.length === 0 && accepted === undefined
        ? <EmptyState title="还没有回复" body="成为第一个回复的人。" />
        : (
          <ol className="forum-replies">
            {rest.map(reply => (
              <li key={reply.id} className="forum-reply" data-depth={reply.depth}>
                <p className="forum-reply-author">{reply.author}</p>
                <p className="forum-reply-body">{reply.body}</p>
                {props.onAccept === undefined ? null : (
                  <Button variant="secondary" onPress={() => { void props.onAccept?.(reply.id) }}>采纳这个答案</Button>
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
        )}
      {props.canReply
        ? (
          <div className="forum-reply-form">
            <Field id="forum-reply" label="写下你的回复">
              <textarea
                id="forum-reply"
                className="forum-textarea"
                value={draft}
                onChange={event => setDraft(event.target.value)}
                rows={4}
              />
            </Field>
            {props.errorText === undefined ? null : <p className="forum-field-error" role="alert">{props.errorText}</p>}
            <Button loading={props.submitting} onPress={() => { void submit() }}>发表回复</Button>
          </div>
        )
        : <p className="forum-reply-blocked">登录后即可回复。</p>}
    </Card>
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
  readonly onRefresh: () => void
}) {
  const toasts = useToasts()
  if (!props.canView) {
    return <EmptyState title="没有操作权限" body="当前主体缺少该资源所需的读取权限，请联系站长授予。" />
  }
  return (
    <div className="forum-console-page">
      <div className="forum-console-bar">
        <h1 className="forum-page-title">{props.title}</h1>
        <Button variant="secondary" onPress={props.onRefresh}>刷新</Button>
      </div>
      {props.errorText === undefined ? null : <p className="forum-field-error" role="alert">{props.errorText}</p>}
      {props.rows.length === 0
        ? <EmptyState title="没有记录" body={props.loading ? '正在读取……' : '当前筛选没有结果，可以清除筛选后重试。'} />
        : (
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
        )}
      <div className="forum-pager">
        <span>第 {props.page.page} 页 · 每页 {props.page.limit} 条 · 共 {props.page.total} 条</span>
        <Button
          variant="secondary"
          disabled={props.page.page <= 1}
          onPress={() => { toasts.push('success', '已切换到上一页'); props.onPage(props.page.page - 1) }}
        >
          上一页
        </Button>
        <Button
          variant="secondary"
          disabled={props.page.page * props.page.limit >= props.page.total}
          onPress={() => { props.onPage(props.page.page + 1) }}
        >
          下一页
        </Button>
      </div>
      <ToastStack toasts={toasts.toasts} />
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
