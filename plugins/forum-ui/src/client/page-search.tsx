/**
 * The search page's parts: the form, the result list and the empty state.
 *
 * Search is a page, not a widget: the reader types, the site answers, and the hits
 * open the same topic cards the feed shows — one navigation grammar for the whole
 * site, so a hit never needs a different "how do I open this".
 *
 * 搜索页的零件：表单、结果列表与空态。
 *
 * 搜索是一个页面而不是一个小部件：读者输入，站点答复，命中打开的正是流里那些话题卡片——全站共用一套导航语法，命中因此
 * 不需要另一套「怎么打开」。
 *
 * @module @veren/forum-ui/client/page-search
 */

import { useState } from 'react'
import type { FormEvent } from 'react'
import type { ForumKey } from './locales.ts'
import { Button, EmptyState } from './basic.tsx'
import { Chip } from './display.tsx'
import { Icon } from './icons.tsx'
import { searchTopics, type SearchHitView } from './api-actions.ts'

/**
 * The search form: one field, submitted on Enter or by the button.
 * 搜索表单：一个输入框，回车或按钮提交。
 * @param props - the keyword, its setter and the submit action.
 * @returns the element tree.
 */
export function SearchForm(props: {
  readonly keyword: string
  readonly busy: boolean
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly onKeyword: (value: string) => void
  readonly onSubmit: (keyword: string) => void
}) {
  const submit = (event: FormEvent): void => {
    event.preventDefault()
    if (!props.busy) props.onSubmit(props.keyword)
  }
  return (
    <form className="forum-search-form" role="search" onSubmit={submit}>
      <input
        className="forum-input"
        type="search"
        value={props.keyword}
        placeholder={props.t?.('searchPlaceholder') ?? '搜索话题…'}
        aria-label={props.t?.('search') ?? '搜索'}
        onChange={event => props.onKeyword(event.target.value)}
      />
      <Button loading={props.busy} onPress={() => props.onSubmit(props.keyword)}>
        <Icon name="sparkles" />
        {props.t?.('search') ?? '搜索'}
      </Button>
    </form>
  )
}

/**
 * The list of hits, each opening the object it names.
 * 命中列表，每一条都打开它所指名的对象。
 * @param props - the hits and the open action.
 * @returns the element tree.
 */
export function SearchResults(props: {
  readonly hits: readonly SearchHitView[]
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly onOpen: (hit: SearchHitView) => void
}) {
  return (
    <ol className="forum-search-hits">
      {props.hits.map(hit => <SearchHit key={`${hit.kind}-${hit.id}`} hit={hit} t={props.t} onOpen={props.onOpen} />)}
    </ol>
  )
}

/**
 * Render one hit: what it is, what it says, and where it goes.
 * 渲染一条命中：它是什么、说了什么、通向哪里。
 * @param props - the hit and the open action.
 * @returns the element tree.
 */
function SearchHit(props: {
  readonly hit: SearchHitView
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly onOpen: (hit: SearchHitView) => void
}) {
  const hit = props.hit
  return (
    <li className="forum-search-hit">
      <button type="button" className="forum-search-hit-body" onClick={() => props.onOpen(hit)}>
        <span className="forum-search-hit-head">
          <Chip tone={hit.kind === 'topic' ? 'primary' : 'info'}>
            {hit.kind === 'topic' ? props.t?.('topics') ?? '话题' : hit.kind === 'article' ? props.t?.('articles') ?? '文章' : props.t?.('member') ?? '成员'}
          </Chip>
          <span className="forum-search-hit-title">{hit.title}</span>
        </span>
        {hit.snippet === '' ? null : <span className="forum-search-hit-snippet">{hit.snippet}</span>}
      </button>
    </li>
  )
}

/**
 * The page states search answers with: nothing typed, no hits, or a failure.
 * 搜索要答复的那些状态：还没输入、没有命中，或失败。
 * @param props - whether a search ran, whether it is busy and what it found.
 * @returns the empty state, or nothing while hits exist.
 */
export function SearchState(props: {
  readonly searched: boolean
  readonly busy: boolean
  readonly hits: readonly SearchHitView[]
  readonly t?: ((key: ForumKey) => string) | undefined
}) {
  if (props.busy || props.hits.length > 0) return null
  if (!props.searched) {
    return <EmptyState title={props.t?.('searchIdleTitle') ?? '搜索这个社区'} body={props.t?.('searchIdleBody') ?? '输入关键词，找一找这里讨论过的话题。'} />
  }
  return <EmptyState title={props.t?.('noHitsTitle') ?? '没有找到相关内容'} body={props.t?.('noHitsBody') ?? '换个更短的关键词再试一次。'} />
}

/** Hook up a search form to the site's search route. 把搜索表单接到站点的搜索路由。 */
export function useSearch(): {
  readonly keyword: string
  readonly busy: boolean
  readonly searched: boolean
  readonly hits: readonly SearchHitView[]
  readonly onKeyword: (value: string) => void
  readonly run: (keyword: string) => void
} {
  const [keyword, setKeyword] = useState('')
  const [busy, setBusy] = useState(false)
  const [searched, setSearched] = useState(false)
  const [hits, setHits] = useState<readonly SearchHitView[]>([])
  return {
    keyword, busy, searched, hits,
    onKeyword: setKeyword,
    run: next => {
      setBusy(true)
      setSearched(true)
      setKeyword(next)
      void searchTopics(globalThis.fetch.bind(globalThis), next).then(found => {
        setHits(found)
        setBusy(false)
      })
    },
  }
}
