/** @jsxRuntime automatic @jsxImportSource @veren/prompt-core */
/**
 * 页面共享基建（模块级槽位 + 装配期绑定）。页面组件在 page-calendar.tsx /
 * page-post.tsx——各自一个职责域。
 * The pages' shared infrastructure (the module-level slot bound at assembly).
 * The page components live in page-calendar.tsx / page-post.tsx.
 * @module @veren/postiz/pages
 */
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { ContentBlock } from '@deepseek-ai/dsh-llm'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import { APP_ID } from './app.ts'
/** 支持的语言 / supported languages */
export type Lang = 'zh' | 'en'

/** 双语文案（页面树是唯一取词方）/ the bilingual strings (the page trees are the only consumers) */
export const STRINGS = {
  snapshot: {
    zh: '正文是打开时刻的首屏快照；发布库真身以 list_posts 的返回与首屏消息为准。',
    en: 'The body is the open-time snapshot; the store\'s real body is what list_posts returns and what the first-screen message delivers.',
  },
} as const

/** 取词函数 / a named resolver */
export const tSnapshot = (lang: Lang = 'zh') => STRINGS.snapshot[lang]

/** 应用内 URL 前缀 / the app-scoped URL prefix */
export const URL_PREFIX = `/apps/${APP_ID}`

/** 工具对外名：postiz__<localName> / the external tool name */
export const externalName = (localName: string): string => `postiz__${localName}`

/** 装配期绑定的运行时 / the assembly-bound runtime */
export interface PostizRuntime {
  /** 工具矩阵（全名） / the tool matrix (full-named) */
  readonly tools: readonly ToolDefinition[]
  /** 发布库（首屏取数的唯一正道）/ the publishing store (the only straight path for first screens) */
  readonly store: PublishingStorageLite
}

/** 媒体行的页面投影 / a media row's page projection */
export interface MediaRowLite {
  readonly id: string
  readonly name: string
  readonly type: 'image' | 'video'
  readonly fileSize: number
  readonly status: 'processing' | 'ready' | 'error'
  readonly processingError?: string
}

/** 渠道行的页面投影（不含令牌）/ a channel row's page projection (no token) */
export interface ChannelRowLite {
  readonly id: string
  readonly name: string
  readonly providerIdentifier: string
  readonly state: string
  readonly deletedAt?: string
}

/** 成员行的页面投影 / a membership row's page projection */
export interface MemberRowLite {
  readonly membershipId: string
  readonly email: string
  readonly role: string
  readonly state: string
}

/** 只读配额投影（页面不 import 计费实现）/ the read-only quota projection (pages import no billing implementation) */
export interface QuotaLite {
  readonly plan: string
  readonly channelLimit: number
  readonly channelUsed: number
  readonly aiUsed: number
  readonly aiLimit: number
}

/** 页面读取面：每个页面只拿它需要的只读投影，页面不 import Service 类 /
 * the pages' read face: each page takes only the read projections it needs, and pages import no Service class */
export interface PublishingStorageLite {
  readonly posts: () => readonly PostRowLite[]
  readonly media: () => readonly MediaRowLite[]
  readonly channels: () => readonly ChannelRowLite[]
  readonly members: () => readonly MemberRowLite[]
  readonly quota: () => QuotaLite
}

/** 页面侧行投影 / the page-side row projection */
export interface PostRowLite {
  readonly id: string
  readonly groupId: string
  readonly providerIdentifier: string
  readonly state: string
  readonly publishAtUtc: string
  readonly content: string
  readonly releaseUrl?: string
  readonly error?: string
  readonly parentPostId?: string
}

let runtime: PostizRuntime | undefined

/** 装配时绑定 / binds at assembly time */
export function bindPostizRuntime(bound: PostizRuntime): void {
  runtime = bound
}

/** 取绑定的运行时；未绑定 = 装配错误 fail loud / the bound runtime; unbound = an assembly error, fail loud */
export function requireRuntime(): PostizRuntime {
  if (runtime === undefined) {
    throw new Error('[postiz] the postiz runtime is not bound; the app wiring must run before pages open')
  }
  return runtime
}

/** 按本地名取全名工具定义 / looks up a full-named tool by local name */
export function toolOf(localName: string): ToolDefinition {
  const name = externalName(localName)
  const found = requireRuntime().tools.find((tool) => tool.name === name)
  if (found === undefined) throw new Error(`[postiz] tool ${name} is not defined`)
  return found
}

/** 页面自推消息（首屏真身；source 标记 app/page 同宿主 PAGE 块）/
 * pushes one page message (the first-screen real body; the source marks app/page) */
export function followupText(agent: Agent, text: string): void {
  agent.followup(createUserMessage({ content: [{ type: 'text', text }] as ContentBlock[], source: { kind: 'app/page' } }))
}

/** 首屏自推里的本页链接行 / the page-link line of a first-screen message
 *
 * 行文本由本函数生成，页面文件里不写字面量：首屏文案的字面量会被模型面检查
 * 逐字读成"承诺"，而 URL 行不是工具承诺。
 * The line's text comes from here, so the page files carry no literal: a
 * first-screen literal is read verbatim as a promise by the model-surface gate,
 * and a URL line is not a tool promise.
 * @param page - the page name under the app prefix, such as `analytics`.
 * @returns the line the first screen ends with.
 */
export function pageLink(page: string): string {
  return `本页链接 ${URL_PREFIX}/${page}`
}

/** 宿主的消息源扩表（app/page 同 app-host 的声明逐字一致）/
 * the host's message-source extension (verbatim with app-host's declaration) */
declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    /** 该页面会话的 PAGE 块与本页正文自推 / the page session's PAGE block and this body's own followups */
    'app/page': { kind: 'app/page' }
  }
}
