/** @jsxRuntime automatic @jsxImportSource @veren/prompt-core */
/**
 * The shared page runtime: the one place a page body reaches the forum service.
 *
 * Page bodies cannot take a `ctx` — they run on the page session's own agent — so
 * the service face is bound once at assembly time into a module slot and read back
 * by each body. The slot is bound before any page can open, so an unbound read is an
 * assembly error and fails loudly rather than rendering a half page.
 *
 * 共享的页面运行时：页面正文触达论坛服务的唯一地点。
 *
 * 页面正文不能拿 `ctx`——它们在页面会话自己的 agent 上运行——因此服务面在装配时一次性绑进模块槽位，由每个正文读回。
 * 槽位在任何页面能打开之前就已绑定，因此未绑定的读取是装配错误，会响亮失败而不是渲染半个页面。
 *
 * @module @veren/forum-app/runtime
 */

import type { Agent } from '@deepseek-ai/dsh-agent'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type { ContentBlock } from '@deepseek-ai/dsh-llm'
import type { ArticleSummaryView, CatalogQuery, SearchHit, TopicDetailView } from '@veren/forum'
import type { PageFC } from '@veren/prompt-page'

/** The guest-visible configuration a page renders in its chrome. 页面在外壳里渲染的访客可见配置。 */
export interface PublicConfigFace {
  readonly siteTitle: string
  readonly siteDescription: string
  readonly modules: Readonly<Record<string, boolean>>
  readonly loginMethods: readonly string[]
}

/** One catalog page as the pages read it. 页面读取的一页目录。 */
export interface CatalogFace {
  readonly topics: readonly {
    readonly id: string
    readonly title: string
    readonly author: string
    readonly replyCount: number
    readonly viewCount: number
    readonly tags: readonly string[]
    readonly pinned: boolean
  }[]
  readonly nextCursor: string
  readonly hasMore: boolean
}

/** What a page body may read: the service face, narrowed to reads. 页面正文可读的内容：收窄到读取的服务面。 */
export interface ForumPageFace {
  publicConfig(): Promise<PublicConfigFace>
  catalog(query: CatalogQuery): Promise<CatalogFace>
  topic(id: string): Promise<TopicDetailView | undefined>
  article(id: string): Promise<ArticleSummaryView | undefined>
  search(keyword: string): Promise<readonly SearchHit[]>
  inbox(memberId: string): Promise<{
    readonly unread: number
    readonly messages: readonly {
      readonly id: string
      readonly title: string
      readonly status: 'unread' | 'read'
    }[]
  }>
  overview(): Promise<{
    readonly metrics: Readonly<Record<string, number>>
    readonly pending: Readonly<Record<string, number>>
    readonly recent: {
      readonly topics: readonly { readonly id: string; readonly title: string }[]
      readonly users: readonly { readonly id: string; readonly title: string }[]
    }
  }>
  list(resource: string, page: number): Promise<{
    readonly rows: readonly Readonly<Record<string, unknown>>[]
    readonly page: { readonly page: number; readonly limit: number; readonly total: number }
  }>
}

/** The module-level slot the assembly binds once. 装配一次性绑定的模块槽位。 */
let slot: ForumPageFace | undefined

/**
 * Bind the service face at assembly time.
 * @param face - what page bodies may read.
 */
export function bindForumFace(face: ForumPageFace): void {
  slot = face
}

/**
 * Read the bound face, or fail loudly.
 * @returns the service face.
 */
export function requireForumFace(): ForumPageFace {
  if (slot === undefined) {
    throw new Error('[forum-app] the forum face is not bound; the application must register before any page opens')
  }
  return slot
}

/**
 * Send one text message into the page session's conversation.
 *
 * This is how a first-screen read reports its facts: the body starts the read in an
 * effect and the result rides a follow-up into the context, so the model sees real
 * data instead of an empty page.
 * 把一段文本发进页面会话的对话。首屏读取就是这样报告事实的：正文在 effect 里发起读取，结果搭一条后续消息进上下文，
 * 因此模型看到的是真实数据而不是一个空页面。
 * @param agent - the page session's agent.
 * @param text - the message.
 */
export function deliver(agent: Agent, text: string): void {
  agent.followup(createUserMessage({
    content: [{ type: 'text', text }] as ContentBlock[],
    source: { kind: 'user' },
  }))
}

/**
 * Start one first-screen read for a page.
 *
 * The read runs in the agent's fiber, so it dies with the session; a failure is
 * delivered as text rather than thrown, because an empty page with an honest reason
 * is more useful to the model than a broken session.
 * 为一个页面启动一次首屏读取。读取运行在 agent 的 fiber 里，因此随会话结束；失败以文本送达而不是抛出，因为一个带着
 * 诚实原因的空白页比一个坏掉的会话对模型更有用。
 * @param agent - the page session's agent.
 * @param label - the page name, used in the failure line.
 * @param read - the body of the read.
 */
export function firstScreen(
  agent: Agent,
  label: string,
  read: (face: ForumPageFace) => Promise<string>,
): void {
  agent.ctx.effect(async () => {
    try {
      deliver(agent, await read(requireForumFace()))
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error)
      deliver(agent, `${label}读取失败：${reason}——如实告知用户，不要编造内容；重开本页 URL 即可重取。`)
    }
    return async () => undefined
  }, `forum-app:${label}:first-screen`)
}

/** The props every page body receives; `id` and `q` carry URL parameters. 每个页面正文收到的属性；`id` 与 `q` 承载 URL 参数。 */
export type PageProps = Record<string, string>

/** The shape of one page body. 一个页面正文的形状。 */
export type Body = PageFC<PageProps>
