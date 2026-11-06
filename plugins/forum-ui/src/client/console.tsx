/**
 * The console page components: one table parameterised by resource, columns and permissions.
 *
 * components/business.md §3.3 gives the console one table component rather than thirteen
 * hand-written ones, because thirteen hand-written tables drift the moment someone adds a
 * fourteenth. The page is deliberately generic: it knows rows, columns and a pager, and
 * nothing about topics, users or reports.
 *
 * 运营台页面组件：一张按资源、列与权限参数化的表格。
 *
 * components/business.md §3.3 给运营台一个按资源、列与权限参数化的表格组件，而不是十三张手写的，因为十三张手写表格会在某人
 * 添加第十四张的那一刻开始漂移。页面刻意通用：它认得行、列与分页，对话题、成员或举报一无所知。
 *
 * @module @veren/forum-ui/client/console
 */

import type { ReactNode } from 'react'
import type { ForumKey } from './locales.ts'
import { Button, EmptyState, ToastStack, useToasts } from './basic.tsx'

/**
 * The console data page: filters, a table, a pager and a detail action.
 * 运营台数据页：筛选、表格、分页与详情动作。
 * @param props - the resource, its columns and its page.
 * @returns the page.
 */
export function ConsoleDataPage<T>(props: {
  readonly title: string
  readonly columns: readonly {
    readonly key: string
    readonly header: string
    readonly render: (row: T) => ReactNode
  }[]
  readonly rows: readonly T[]
  readonly keyOf?: ((row: T, index: number) => string) | undefined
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
        : <ConsoleTable columns={props.columns} rows={props.rows} {...props.keyOf === undefined ? { keyOf: (_row: T, index: number) => String(index) } : { keyOf: props.keyOf }} />}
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
type ConsoleColumnLike<T = Readonly<Record<string, unknown>>> = {
  readonly key: string
  readonly header: string
  readonly render: (row: T) => ReactNode
}

/**
 * Render one page of console rows as a table.
 * 把一页运营台行渲染成表格。
 * @param props - the column definitions and the rows.
 * @returns the element tree.
 */
function ConsoleTable<T>(props: {
  readonly columns: readonly ConsoleColumnLike<T>[]
  readonly rows: readonly T[]
  readonly keyOf: (row: T, index: number) => string
}) {
  return (
    <table className="forum-table">
      <thead>
        <tr>{props.columns.map(column => <th key={column.key} scope="col">{column.header}</th>)}</tr>
      </thead>
      <tbody>
        {props.rows.map((row, index) => (
          <tr key={props.keyOf(row, index)}>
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
