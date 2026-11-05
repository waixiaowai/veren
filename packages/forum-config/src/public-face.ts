/**
 * The public read face: what an anonymous visitor may see, and nothing more.
 *
 * config.md key decision 3 draws the line sharply — credentials never leave the
 * admin face. This module is that boundary expressed as a function, so the
 * answer to "does the guest see the SMTP password" is one function to read
 * rather than a search across every HTTP handler.
 *
 * 公开读取面：匿名访客能看到的全部内容，不多一项。
 *
 * config.md 关键决策 3 划得很清楚——凭据永不离开运营台读取面。本模块把这条边界写成一个函数，
 * 因此「访客能看到 SMTP 密码吗」只需要读一个函数，而不必在每个 HTTP 处理器里搜。
 *
 * @module @veren/forum-config/public
 */

import type { ConfigSnapshot, ModuleSwitches } from './snapshot.ts'

/** What an anonymous visitor may read (config.md §2, "公开读取面"). 匿名访客可读的内容（config.md §2「公开读取面」）。 */
export interface PublicConfig {
  readonly siteTitle: string
  readonly siteDescription: string
  readonly siteLogo: string
  readonly siteKeywords: string
  readonly siteBaseUrl: string
  /** Which content modules are open, so the UI can hide the others. 哪些内容模块开启，界面据此隐藏其余入口。 */
  readonly modules: ModuleSwitches
  /** Which login methods are available. 可用的登录方式。 */
  readonly loginMethods: readonly string[]
  /** Whether a verified mailbox is required to post, so the UI can prompt early. 发帖是否要求邮箱验证，界面据此提前提示。 */
  readonly emailVerificationRequired: boolean
}

/**
 * Project the snapshot onto the anonymous read face.
 *
 * Anything not returned here is either credential material or operator-only
 * configuration; adding a field to this function is the only way to publish
 * one, which keeps the omission deliberate.
 * 把快照投影到匿名读取面。这里没返回的内容要么是凭据，要么是仅运营可见的配置；新增字段的唯一
 * 途径就是改这个函数，因此「漏掉」永远是有意的。
 * @param snapshot - the full configuration.
 * @returns the guest-visible subset.
 */
export function publicConfigOf(snapshot: ConfigSnapshot): PublicConfig {
  return {
    siteTitle: snapshot.site.title,
    siteDescription: snapshot.site.description,
    siteLogo: snapshot.site.logo,
    siteKeywords: snapshot.site.keywords,
    siteBaseUrl: snapshot.site.baseUrl,
    modules: snapshot.modules,
    loginMethods: loginMethodsOf(snapshot),
    emailVerificationRequired: snapshot.publish.emailVerifiedForTopic
      || snapshot.publish.emailVerifiedForArticle
      || snapshot.publish.emailVerifiedForComment,
  }
}

/**
 * Name every login method that is currently available.
 * @param snapshot - the full configuration.
 * @returns the method names, in a stable display order.
 */
function loginMethodsOf(snapshot: ConfigSnapshot): readonly string[] {
  const methods: string[] = []
  if (snapshot.login.password) methods.push('password')
  if (snapshot.login.sms) methods.push('sms')
  if (snapshot.login.weixin.enabled) methods.push('weixin')
  if (snapshot.login.google.enabled) methods.push('google')
  if (snapshot.login.github.enabled) methods.push('github')
  for (const provider of snapshot.login.oidc) {
    if (provider.enabled) methods.push(`oidc:${provider.providerKey}`)
  }
  return methods
}

/**
 * Whether a content module is open for publishing.
 *
 * The question every publish path asks first; a closed module refuses with a
 * generic domain error rather than a fixed code, because it is an operational
 * choice rather than a member condition.
 * 某个内容模块是否开放发布。每条发布路径最先问的问题；模块关闭以通用领域错误拒绝而非固定码，
 * 因为那是运营选择，不是成员条件。
 * @param snapshot - the full configuration.
 * @param kind - the content kind being published.
 * @returns true when the module is open.
 */
export function moduleOpen(snapshot: ConfigSnapshot, kind: keyof ModuleSwitches): boolean {
  return snapshot.modules[kind]
}
