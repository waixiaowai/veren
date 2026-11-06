/**
 * The inbox section: the member's messages, their unread count and the mark-all action.
 *
 * business.md §2 lists the inbox under the member centre; what it needs from this
 * component is only the list and one write action, so that is all it takes. The unread
 * count and the action share one row instead of a card title, because the page title
 * already says "Messages".
 *
 * 收件箱区：成员的站内信、未读数与全部已读动作。
 *
 * business.md §2 把收件箱列在成员中心；它从这个组件需要的只有列表与一个写动作，因此也只接收这些。未读数与动作共用一行而不是
 * 卡片标题，因为页面标题已经写着「我的消息」。
 *
 * @module @veren/forum-ui/client/inbox
 */

import { useState } from 'react'
import type { ForumKey } from './locales.ts'
import { Button, Card, EmptyState } from './basic.tsx'
import { Chip } from './display.tsx'
import { Icon } from './icons.tsx'

/**
 * The inbox list with its mark-all-read action.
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
      {/* 未读数与「全部标为已读」同在一行：卡片标题若再写「我的消息（未读 N）」会与页面标题重复。 */}
      {/* Unread count and the mark-all action share one row: a card titled "Messages (N unread)" would
          repeat the page title directly above it. */}
      <div className="forum-inbox-head">
        <span className="forum-inbox-count">
          <span className={`forum-inbox-dot${props.unread > 0 ? ' is-on' : ''}`} aria-hidden="true" />
          {props.t?.('unread') ?? '未读'} {props.unread}
        </span>
        <Button
          variant="secondary"
          loading={busy}
          disabled={props.unread === 0}
          onPress={() => { setBusy(true); void props.onMarkAllRead().finally(() => setBusy(false)) }}
        >
          {props.t?.('markAllRead') ?? '全部标为已读'}
        </Button>
      </div>
      <ol className="forum-inbox">
        {props.messages.map(message => (
          <li key={message.id} className={message.status === 'unread' ? 'forum-inbox-item is-unread' : 'forum-inbox-item'}>
            <span className="forum-inbox-icon" aria-hidden="true"><Icon name="mail" size={16} /></span>
            <span className="forum-inbox-title">{message.title}</span>
            {message.status === 'unread'
              ? <Chip tone="primary">{props.t?.('unread') ?? '未读'}</Chip>
              : <Chip tone="neutral">{props.t?.('read') ?? '已读'}</Chip>}
          </li>
        ))}
      </ol>
    </Card>
  )
}
