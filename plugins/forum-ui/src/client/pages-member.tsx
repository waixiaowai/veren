/**
 * The member pages: one profile and the favourites, assembled from `page-member.tsx`.
 *
 * They live apart from `pages.tsx` because that file assembles the screens the feed
 * navigates between, while these two are reached from a person (an author link, a
 * favourites button) — a different entry, so a different module.
 *
 * 成员页：一份资料与收藏，由 `page-member.tsx` 的零件装配。
 *
 * 它们与 `pages.tsx` 分开住，因为那个文件装配流在屏间导航的那些页面，而这两页是从「人」（作者链接、收藏按钮）进入的——
 * 入口不同，模块也不同。
 *
 * @module @veren/forum-ui/client/pages-member
 */

import type { ForumKey } from './locales.ts'
import { MainShell, PageState } from './composite.tsx'
import { FavoritesList, MemberBack, MemberCard } from './page-member.tsx'
import type { FavoriteItem, MemberProfile } from './api-member.ts'
/** What the profile page receives. 资料页收到的内容。 */
export interface ProfilePageProps {
  /** 翻译函数，使每句文字都跟着语言切换。 / The translator, so every sentence follows the language. */
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly profile: MemberProfile | undefined
  readonly failure: 'notLogin' | 'noPermission' | 'network' | 'unexpected' | undefined
  readonly onBack: () => void
}

/**
 * The profile page: one identity card on the reading measure.
 * 资料页：阅读度量上的一张身份卡。
 * @param props - the profile and its state.
 * @returns the page.
 */
export function ProfilePage(props: ProfilePageProps) {
  return (
    <MainShell width="reading">
      <MemberBack t={props.t} onBack={props.onBack} />
      {props.profile === undefined
        ? <PageState t={props.t} state={props.failure === undefined ? 'loading' : 'error'} onRetry={props.onBack}>{null}</PageState>
        : <MemberCard profile={props.profile} t={props.t} />}
    </MainShell>
  )
}

/** What the favourites page receives. 收藏页收到的内容。 */
export interface FavoritesPageProps {
  /** 翻译函数，使每句文字都跟着语言切换。 / The translator, so every sentence follows the language. */
  readonly t?: ((key: ForumKey) => string) | undefined
  readonly items: readonly FavoriteItem[] | undefined
  readonly failure: 'notLogin' | 'noPermission' | 'network' | 'unexpected' | undefined
  readonly onOpen: (item: FavoriteItem) => void
  readonly onBack: () => void
}

/**
 * The favourites page: the list of what the reader saved.
 * 收藏页：读者存下的内容的那份列表。
 * @param props - the items and their state.
 * @returns the page.
 */
export function FavoritesPage(props: FavoritesPageProps) {
  return (
    <MainShell width="reading">
      <MemberBack t={props.t} onBack={props.onBack} />
      <h1 className="forum-page-title">{props.t?.('myFavorites') ?? '我的收藏'}</h1>
      {props.items === undefined
        ? <PageState t={props.t} state={props.failure === undefined ? 'loading' : 'error'} onRetry={props.onBack}>{null}</PageState>
        : <FavoritesList items={props.items} t={props.t} onOpen={props.onOpen} />}
    </MainShell>
  )
}
