/**
 * Validation of a configuration patch: one rejected field, nothing written.
 *
 * config.md key decision 2 is "validate first, then commit every key at once —
 * never a partial save". This module owns the "validate first" half: it returns
 * the field paths that are invalid, and the store refuses to write when that
 * list is non-empty, so a site can never be left half-configured.
 *
 * 配置补丁校验：一个字段被拒，就一个键都不写。
 *
 * config.md 关键决策 2 是「先校验后落库，一次提交全部键——绝不部分保存」。本模块负责「先校验」
 * 那一半：返回不合法的字段路径，存储在这份清单非空时拒绝写入，站点因此不可能停在半配置状态。
 *
 * @module @veren/forum-config/validate
 */

import type { MessageType } from '@veren/forum-domain'
import {
  MAX_SCRIPT_CODE_BYTES, MAX_SCRIPT_INJECTIONS, MAX_SCRIPT_NAME_CHARS,
  type ConfigPatch, type ScriptInjection,
} from './snapshot.ts'

/** One rejected field. 一个被拒的字段。 */
export interface FieldIssue {
  /** Dotted path of the offending field. 出错字段的点分路径。 */
  readonly path: string
  /** Localised explanation. 本地化说明。 */
  readonly message: string
}

/**
 * Validate a patch against the bounds the design states.
 *
 * Every rule below maps to one clause of config.md or trust.md; the `path` each
 * issue carries is what the operator UI highlights, so it must stay stable.
 * 按设计给出的边界校验补丁。下面每条规则对应 config.md 或 trust.md 的一处条款；每个问题携带的
 * `path` 正是运营界面要高亮的字段，因此必须稳定。
 * @param patch - the patch about to be saved.
 * @returns every issue found; an empty list means the patch may be written.
 */
export function validateConfigPatch(patch: ConfigPatch): readonly FieldIssue[] {
  const issues: FieldIssue[] = []
  if (patch.qa !== undefined) issues.push(...validateBounty(patch.qa))
  if (patch.publish !== undefined) issues.push(...validateThresholds(patch.publish))
  if (patch.attachment !== undefined) issues.push(...validateAttachment(patch.attachment))
  if (patch.emailNoticeIntervalSeconds !== undefined && patch.emailNoticeIntervalSeconds < 0) {
    issues.push({ path: 'emailNoticeIntervalSeconds', message: '邮件节流间隔不能为负' })
  }
  if (patch.scriptInjections !== undefined) issues.push(...validateScripts(patch.scriptInjections))
  if (patch.login?.oidc !== undefined) issues.push(...validateOidc(patch.login.oidc))
  if (patch.site?.navs !== undefined) issues.push(...validateLinks('site.navs', patch.site.navs))
  if (patch.site?.footerLinks !== undefined) {
    issues.push(...validateLinks('site.footerLinks', patch.site.footerLinks))
  }
  return issues
}

/**
 * The bounty lower bound may not exceed the upper bound (CF-4).
 * @param qa - the bounty patch.
 * @returns issues found.
 */
function validateBounty(qa: NonNullable<ConfigPatch['qa']>): FieldIssue[] {
  const issues: FieldIssue[] = []
  if (qa.min !== undefined && qa.min < 0) issues.push({ path: 'qa.min', message: '悬赏下限不能为负' })
  if (qa.max !== undefined && qa.max < 0) issues.push({ path: 'qa.max', message: '悬赏上限不能为负' })
  if (qa.min !== undefined && qa.max !== undefined && qa.min > qa.max) {
    issues.push({ path: 'qa.min', message: '悬赏下限不得大于上限' })
  }
  return issues
}

/**
 * Token lifetime and observation window must be non-negative (CF-6 / trust.md §2).
 * @param publish - the publish-threshold patch.
 * @returns issues found.
 */
function validateThresholds(publish: NonNullable<ConfigPatch['publish']>): FieldIssue[] {
  const issues: FieldIssue[] = []
  if (publish.observeSeconds !== undefined && publish.observeSeconds < 0) {
    issues.push({ path: 'publish.observeSeconds', message: '观察期秒数不能为负' })
  }
  if (publish.tokenExpireDays !== undefined && publish.tokenExpireDays <= 0) {
    issues.push({ path: 'publish.tokenExpireDays', message: '令牌有效天数必须大于零' })
  }
  return issues
}

/**
 * Attachment bounds must be positive and the extension list non-empty.
 * @param attachment - the attachment patch.
 * @returns issues found.
 */
function validateAttachment(attachment: NonNullable<ConfigPatch['attachment']>): FieldIssue[] {
  const issues: FieldIssue[] = []
  if (attachment.maxSizeMB !== undefined && attachment.maxSizeMB <= 0) {
    issues.push({ path: 'attachment.maxSizeMB', message: '单文件大小上限必须大于零' })
  }
  if (attachment.maxCount !== undefined && attachment.maxCount < 0) {
    issues.push({ path: 'attachment.maxCount', message: '附件数量上限不能为负' })
  }
  if (attachment.allowedTypes !== undefined && attachment.allowedTypes.length === 0) {
    issues.push({ path: 'attachment.allowedTypes', message: '附件白名单不能为空（默认拒绝未知类型）' })
  }
  return issues
}

/**
 * Script injections: count, name length, body size, and the field each kind needs (CF-2).
 * @param scripts - the script list being saved.
 * @returns issues found.
 */
function validateScripts(scripts: readonly ScriptInjection[]): FieldIssue[] {
  const issues: FieldIssue[] = []
  if (scripts.length > MAX_SCRIPT_INJECTIONS) {
    issues.push({ path: 'scriptInjections', message: `注入脚本最多 ${MAX_SCRIPT_INJECTIONS} 条` })
  }
  scripts.forEach((script, index) => {
    const path = `scriptInjections[${index}]`
    if (script.name.length > MAX_SCRIPT_NAME_CHARS) {
      issues.push({ path: `${path}.name`, message: `脚本名不得超过 ${MAX_SCRIPT_NAME_CHARS} 字符` })
    }
    issues.push(...validateScriptBody(path, script))
  })
  return issues
}

/**
 * One script must carry exactly the payload its kind declares and stay under the size cap.
 * @param path - the operator-visible path of this script.
 * @param script - the script being saved.
 * @returns issues found.
 */
function validateScriptBody(path: string, script: ScriptInjection): FieldIssue[] {
  if (script.kind === 'external') {
    if (script.src === undefined || script.src.trim() === '') {
      return [{ path: `${path}.src`, message: '外部脚本必须提供地址' }]
    }
    return []
  }
  const bytes = new TextEncoder().encode(script.code ?? '').length
  if (bytes === 0) return [{ path: `${path}.code`, message: '内联脚本必须提供代码' }]
  if (bytes > MAX_SCRIPT_CODE_BYTES) {
    return [{ path: `${path}.code`, message: `内联脚本不得超过 ${MAX_SCRIPT_CODE_BYTES} 字节` }]
  }
  return []
}

/**
 * OIDC provider keys must be unique and non-empty (CF-2).
 * @param providers - the configured providers.
 * @returns issues found.
 */
function validateOidc(providers: readonly OidcProviderInput[]): FieldIssue[] {
  const issues: FieldIssue[] = []
  const seen = new Set<string>()
  providers.forEach((provider, index) => {
    const key = provider.providerKey.trim()
    if (key === '') {
      issues.push({ path: `login.oidc[${index}].providerKey`, message: '提供方标识不能为空' })
      return
    }
    if (seen.has(key)) {
      issues.push({ path: `login.oidc[${index}].providerKey`, message: '提供方标识不得重复' })
    }
    seen.add(key)
  })
  return issues
}

/**
 * Navigation and footer links need a label and an in-site path.
 * @param path - the operator-visible path of the list.
 * @param links - the links being saved.
 * @returns issues found.
 */
function validateLinks(
  path: string,
  links: readonly { readonly label: string; readonly href: string }[],
): FieldIssue[] {
  const issues: FieldIssue[] = []
  links.forEach((link, index) => {
    if (link.label.trim() === '') {
      issues.push({ path: `${path}[${index}].label`, message: '链接名称不能为空' })
    }
    if (!link.href.startsWith('/') && !link.href.startsWith('https://')) {
      issues.push({ path: `${path}[${index}].href`, message: '链接必须是站内路径或以 https:// 开头' })
    }
  })
  return issues
}

/** One OIDC provider as the operator enters it. 运营者填写的单个 OIDC 提供方。 */
export interface OidcProviderInput {
  readonly providerKey: string
  readonly enabled: boolean
}

/** The message types a notice patch may key on, for exhaustive checks by callers. 通知补丁可用的消息类型，供调用方做穷尽检查。 */
export const NOTICE_TYPES = [
  'topic.comment', 'comment.reply', 'topic.like', 'topic.favorite', 'topic.recommend',
  'topic.delete', 'article.comment', 'level.up', 'badge.grant', 'qa.answer.accepted',
] as const satisfies readonly MessageType[]
