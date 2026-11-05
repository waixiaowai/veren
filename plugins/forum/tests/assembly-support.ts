/**
 * Loading the sixteen packages once, and describing what they export, so the
 * assembly spec can assert on the wiring without repeating fourteen imports in
 * every case.
 *
 * 一次性加载十六个包并描述它们导出了什么，使装配用例可以对接线断言，而不必在每个用例里重复十四个 import。
 */

import * as domain from '@veren/forum-domain'
import * as config from '@veren/forum-config'
import * as access from '@veren/forum-access'
import * as store from '@veren/forum-store'
import * as account from '@veren/forum-account'
import * as trust from '@veren/forum-trust'
import * as growth from '@veren/forum-growth'
import * as publish from '@veren/forum-publish'
import * as discuss from '@veren/forum-discuss'
import * as engage from '@veren/forum-engage'
import * as media from '@veren/forum-media'
import * as notify from '@veren/forum-notify'
import * as discover from '@veren/forum-discover'
import * as consoleModule from '@veren/forum-console'
import * as bootstrap from '@veren/forum-bootstrap'
import * as http from '@veren/forum-http'
import { Config } from '../src/config.ts'
import type { ForumConfig } from '../src/config.ts'

/**
 * Collect every package by its design-module name.
 * @returns the modules, keyed by short name.
 */
export function domainPackages(): Record<string, Record<string, unknown>> {
  return {
    domain, config, access, store, account, trust, growth, publish, discuss, engage,
    media, notify, discover, console: consoleModule, bootstrap, http,
  }
}

/**
 * Check every design module chapter against the package that owns it.
 *
 * Each entry names the capability a chapter's §2 promises and the export that
 * delivers it; a missing export means the chapter lost its implementation.
 * 对照拥有它的包检查设计文档的每个模块章。每项点明该章 §2 承诺的能力与交付它的导出；缺失的导出意味着那一章失去了实现。
 * @returns which modules are present and which are missing their capability.
 */
export function checkboxOfEveryDesignModule(): { readonly present: readonly string[]; readonly missing: readonly string[] } {
  const checks: readonly { readonly module: string; readonly has: () => boolean }[] = [
    { module: 'account', has: () => typeof account.assertWritable === 'function' && typeof account.resolvePrincipal === 'function' },
    { module: 'publish', has: () => typeof publish.PublishService === 'function' && typeof publish.removeTopic === 'function' },
    { module: 'discuss', has: () => typeof discuss.writeComment === 'function' && typeof discuss.acceptAnswer === 'function' && typeof discuss.castVote === 'function' },
    { module: 'trust', has: () => typeof trust.ModerationGate === 'function' && typeof trust.muteMember === 'function' },
    { module: 'access', has: () => typeof access.can === 'function' && typeof access.guard === 'function' },
    { module: 'growth', has: () => typeof growth.GrowthEngine === 'function' && typeof growth.levelFor === 'function' },
    { module: 'engage', has: () => typeof engage.like === 'function' && typeof engage.checkIn === 'function' },
    { module: 'notify', has: () => typeof notify.sendNotice === 'function' && typeof notify.markAllRead === 'function' },
    { module: 'discover', has: () => typeof discover.search === 'function' && typeof discover.generateSitemap === 'function' },
    { module: 'config', has: () => typeof config.ConfigService === 'function' && typeof config.validateConfigPatch === 'function' },
    { module: 'media', has: () => typeof media.uploadAttachment === 'function' && typeof media.downloadAttachment === 'function' },
    { module: 'console', has: () => typeof consoleModule.overview === 'function' && typeof consoleModule.listPage === 'function' },
    { module: 'bootstrap', has: () => typeof bootstrap.Installer === 'function' && typeof bootstrap.mayPassInstallGate === 'function' },
  ]
  const present = checks.filter(check => check.has()).map(check => check.module)
  const missing = checks.filter(check => !check.has()).map(check => check.module)
  return { present, missing }
}

/**
 * The plugin's configuration defaults, read back through its own schema.
 * @returns the resolved configuration.
 */
export function schemaShape(): ForumConfig {
  return Config({} as ForumConfig) as ForumConfig
}
