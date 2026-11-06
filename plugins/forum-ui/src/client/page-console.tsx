/**
 * The console page's parts: the topic table, its columns and the row actions.
 *
 * They live apart from the screen wiring so the screen stays a wiring list. The table
 * is the one shared `ConsoleDataPage`; this module only decides what a topic's row
 * shows and what a moderator may do to it.
 *
 * 运营台页面的零件：话题表格、它的列与行动作。
 *
 * 它们与屏的接线分开住，好让屏保持一份接线清单。表格就是那张共用的 `ConsoleDataPage`；本模块只决定一行话题显示什么、
 * 管理员能对它做什么。
 *
 * @module @veren/forum-ui/client/page-console
 */

import type { ReactNode } from 'react'
import type { ForumKey } from './locales.ts'
import { Button, EmptyState } from './basic.tsx'
import { Chip } from './display.tsx'
import { ConsoleDataPage } from './console.tsx'
import type { AdminTopicRow, ConsolePage } from './api-console.ts'
import { relativeTimeLabel, relativeTimeOf, TIME_FALLBACK } from './time.ts'

/** What one console action may be. 一次运营动作可以是哪些。 */
export type TopicAction = 'recommend' | 'sticky' | 'solve' | 'delete' | 'restore'

/**
 * The console's topic page: the shared table filled with topic columns.
 * 运营台的话题页：装了话题列的那张共用表格。
 * @param props - the loaded page, the busy flag and the actions.
 * @returns the page.
 */
export function ConsoleTopics(props: {
  readonly page: ConsolePage<AdminTopicRow> | undefined
  readonly loading: boolean
  readonly failure: 'notLogin' | 'noPermission' | 'network' | 'unexpected' | undefined
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly onPage: (page: number) => void
  readonly onRefresh: () => void
  readonly onAction: (action: 'recommend' | 'sticky' | 'solve' | 'delete' | 'restore', row: { readonly id: string }) => Promise<boolean>
  readonly onBack: () => void
  readonly onOpen: (row: AdminTopicRow) => void
}) {
  const t = props.t
  if (props.failure !== undefined) {
    return (
      <div className="forum-console-page">
        <Button variant="secondary" onPress={props.onBack}>{t?.('back') ?? '返回列表'}</Button>
        <EmptyState title={t?.('noPermissionTitle') ?? '没有权限'} body={t?.('noPermissionBody') ?? '运营台需要管理员权限，请联系站长授予。'} />
      </div>
    )
  }
  return (
    <ConsoleDataPage
      title={t?.('consoleTopics') ?? '话题管理'}
      canView
      loading={props.loading}
      page={{ page: props.page?.page ?? 1, limit: props.page?.limit ?? 20, total: props.page?.total ?? 0 }}
      columns={topicColumns(t, props.onOpen, (action, row) => { void props.onAction(action, row) })}
      rows={props.page?.rows ?? []}
      keyOf={(row: AdminTopicRow) => row.id}
      t={t ?? (() => '')}
      onPage={props.onPage}
      onRefresh={props.onRefresh}
      onBack={props.onBack}
    />
  )
}

/**
 * The columns one topic row shows, with the actions a moderator may take.
 * 一行话题显示的列，以及管理员可做的动作。
 * @param t - the translator.
 * @param onOpen - open the topic on the site.
 * @param onAction - one moderation action.
 * @returns the column list.
 */
function topicColumns(
  t: ((key: ForumKey) => string) | undefined,
  onOpen: (row: AdminTopicRow) => void,
  onAction: (action: TopicAction, row: AdminTopicRow) => void,
): readonly { readonly key: string, readonly header: string, readonly render: (row: AdminTopicRow) => ReactNode }[] {
  return [
    { key: 'title', header: t?.('titleLabel') ?? '标题', render: topic => (
      <button type="button" className="forum-rank-title" onClick={() => onOpen(topic)}>{topic.title}</button>
    ) },
    { key: 'author', header: t?.('member') ?? '成员', render: topic => topic.author },
    { key: 'status', header: t?.('statusLabel') ?? '状态', render: topic =>
      topic.status === 'published'
        ? <Chip tone="success">{t?.('statusPublished') ?? '已发布'}</Chip>
        : topic.status === 'pending'
          ? <Chip tone="warning">{t?.('statusPending') ?? '待审核'}</Chip>
          : <Chip tone="danger">{t?.('statusDeleted') ?? '已删除'}</Chip>
    },
    { key: 'counts', header: t?.('metaReplies') ?? '回复', render: topic => `${topic.replyCount} / ${topic.viewCount}` },
    { key: 'createdAt', header: t?.('createdAtLabel') ?? '发布时间', render: topic => (
      <span className="forum-member-count">{relativeTimeLabel(relativeTimeOf(topic.createdAt, Date.now()), key => t?.(key) ?? TIME_FALLBACK[key])}</span>
    ) },
    { key: 'actions', header: t?.('actionsLabel') ?? '动作', render: topic => <RowActions row={topic} t={t} onAction={onAction} /> },
  ]
}

/**
 * The actions one row offers, by its state: a deleted row can only come back, a
 * pending row is audited, a live row can be recommended, pinned, resolved or deleted.
 * 一行提供的动作按状态走：已删除的只能恢复，待审核的进审核，在线的可以推荐、置顶、解决或删除。
 * @param props - the row, the translator and the action callback.
 * @returns the element tree.
 */
function RowActions(props: {
  readonly row: AdminTopicRow
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly onAction: (action: TopicAction, row: AdminTopicRow) => void
}) {
  const row = props.row
  const acts: readonly TopicAction[] = row.status === 'deleted'
    ? ['restore']
    : row.status === 'pending'
      ? []
      : ['recommend', 'sticky', 'solve', 'delete']
  const label = (action: TopicAction): string => ({
    recommend: props.t?.('actRecommend') ?? '推荐',
    sticky: props.t?.('actSticky') ?? '置顶',
    solve: props.t?.('actSolve') ?? '解决',
    delete: props.t?.('delete') ?? '删除',
    restore: props.t?.('actRestore') ?? '恢复',
    audit: props.t?.('actAudit') ?? '审核',
  })[action]
  return (
    <span className="forum-row-actions">
      {acts.map(action => (
        <button key={action} type="button" className="forum-reply-tool" onClick={() => { props.onAction(action, props.row) }}>{label(action)}</button>
      ))}
    </span>
  )
}
