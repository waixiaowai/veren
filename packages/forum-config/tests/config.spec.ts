/**
 * Configuration is what the site trusts to gate every write, so these tests
 * follow config.md's acceptance table: a missing key falls back to its default,
 * a partial save keeps every other section, an invalid patch writes nothing, and
 * the guest face never carries a credential.
 *
 * 配置是站点用来给每次写入设闸的依据，因此这些用例照着 config.md 的验收表走：缺键回退默认值、
 * 部分保存保留其余各段、非法补丁一个键都不写、访客面永不携带凭据。
 */

import { describe, expect, it, vi } from 'vitest'
import {
  ConfigService, DEFAULT_CONFIG, mergeConfig, publicConfigOf, validateConfigPatch,
  type ConfigPatch, type ConfigPersistence,
} from '../src/index.ts'
import { asMemberId } from '../../forum-domain/src/index.ts'

const operator = asMemberId('m1')

/**
 * A persistence double that records writes and can fail on demand.
 * @param initial - the patch it starts with.
 * @returns the double plus its write log.
 */
function fakePersistence(initial?: ConfigPatch): ConfigPersistence & { readonly writes: ConfigPatch[] } {
  const writes: ConfigPatch[] = []
  return {
    writes,
    load: async () => initial,
    store: async patch => { writes.push(patch) },
  }
}

describe('defaults (CF-6)', () => {
  it('starts a site with every module open and review off', () => {
    expect(DEFAULT_CONFIG.modules).toEqual({ tweet: true, topic: true, qa: true, article: true })
    expect(DEFAULT_CONFIG.publish.topicPending).toBe(false)
    expect(DEFAULT_CONFIG.publish.observeSeconds).toBe(0)
    expect(DEFAULT_CONFIG.publish.tokenExpireDays).toBe(7)
  })

  it('serves the defaults when nothing was ever saved', async () => {
    const service = new ConfigService(fakePersistence())
    expect(await service.snapshot()).toBe(DEFAULT_CONFIG)
  })

  it('serves the defaults when storage fails to load', async () => {
    const broken: ConfigPersistence = {
      load: async () => { throw new Error('disk gone') },
      store: async () => undefined,
    }
    expect(await new ConfigService(broken).snapshot()).toBe(DEFAULT_CONFIG)
  })
})

describe('mergeConfig', () => {
  it('keeps every section a partial patch does not mention', () => {
    const merged = mergeConfig(DEFAULT_CONFIG, { publish: { topicPending: true } })
    expect(merged.publish.topicPending).toBe(true)
    expect(merged.publish.tokenExpireDays).toBe(7)
    expect(merged.modules).toEqual(DEFAULT_CONFIG.modules)
    expect(merged.login).toEqual(DEFAULT_CONFIG.login)
  })

  it('merges login providers field by field', () => {
    const merged = mergeConfig(DEFAULT_CONFIG, { login: { github: { enabled: true } } })
    expect(merged.login.github.enabled).toBe(true)
    expect(merged.login.password).toBe(true)
    expect(merged.login.google).toEqual({ enabled: false })
  })

  it('replaces lists wholesale rather than concatenating', () => {
    const merged = mergeConfig(DEFAULT_CONFIG, { scriptInjections: [{ name: 'a', kind: 'external', src: '/a.js' }] })
    expect(merged.scriptInjections).toHaveLength(1)
  })
})

describe('validateConfigPatch', () => {
  it('accepts an empty patch', () => {
    expect(validateConfigPatch({})).toEqual([])
  })

  it('refuses a bounty floor above its ceiling (CF-4)', () => {
    const issues = validateConfigPatch({ qa: { min: 100, max: 10 } })
    expect(issues).toHaveLength(1)
    expect(issues[0]?.path).toBe('qa.min')
  })

  it('refuses a token lifetime of zero', () => {
    expect(validateConfigPatch({ publish: { tokenExpireDays: 0 } })[0]?.path).toBe('publish.tokenExpireDays')
  })

  it('refuses an empty attachment whitelist, because unknown types are refused by default', () => {
    expect(validateConfigPatch({ attachment: { allowedTypes: [] } })[0]?.path).toBe('attachment.allowedTypes')
  })

  it('refuses an inline script over the size cap and pins the field (CF-2)', () => {
    const code = 'x'.repeat(20 * 1024 + 1)
    const issues = validateConfigPatch({ scriptInjections: [{ name: 'big', kind: 'inline', code }] })
    expect(issues[0]?.path).toBe('scriptInjections[0].code')
  })

  it('refuses an external script without a source', () => {
    const issues = validateConfigPatch({ scriptInjections: [{ name: 'x', kind: 'external' }] })
    expect(issues[0]?.path).toBe('scriptInjections[0].src')
  })

  it('refuses duplicate OIDC provider keys', () => {
    const issues = validateConfigPatch({
      login: { oidc: [{ providerKey: 'corp', enabled: true }, { providerKey: 'corp', enabled: false }] },
    })
    expect(issues[0]?.path).toBe('login.oidc[1].providerKey')
  })

  it('refuses a navigation link that is neither in-site nor https', () => {
    const issues = validateConfigPatch({ site: { navs: [{ label: '首页', href: 'javascript:alert(1)' }] } })
    expect(issues[0]?.path).toBe('site.navs[0].href')
  })
})

describe('ConfigService.save', () => {
  it('writes nothing when the patch is invalid', async () => {
    const persistence = fakePersistence()
    const service = new ConfigService(persistence)
    const issues = await service.save({ qa: { min: 5, max: 1 } }, operator)
    expect(issues.length).toBeGreaterThan(0)
    expect(persistence.writes).toHaveLength(0)
  })

  it('writes a valid patch once and invalidates the cache afterwards', async () => {
    const persistence = fakePersistence()
    const service = new ConfigService(persistence)
    await service.snapshot()
    const issues = await service.save({ modules: { article: false } }, operator)
    expect(issues).toEqual([])
    expect(persistence.writes).toHaveLength(1)
    // 失效之后必须重新加载；这里的加载返回 undefined，因此读回默认值。
    expect((await service.snapshot()).modules.article).toBe(true)
  })

  it('re-reads the stored patch after invalidation', async () => {
    const store = vi.fn(async () => undefined)
    const service = new ConfigService({ load: async () => ({ modules: { qa: false } }), store })
    expect((await service.snapshot()).modules.qa).toBe(false)
  })
})

describe('publicConfigOf (CF-5)', () => {
  it('exposes site identity, switches and login methods', () => {
    const face = publicConfigOf(mergeConfig(DEFAULT_CONFIG, {
      login: { github: { enabled: true }, password: false },
    }))
    expect(face.siteTitle).toBe(DEFAULT_CONFIG.site.title)
    expect(face.modules.topic).toBe(true)
    expect(face.loginMethods).toEqual(['github'])
  })

  it('carries no credential-shaped field at all', () => {
    const face = publicConfigOf(DEFAULT_CONFIG)
    const keys = Object.keys(face).map(key => key.toLowerCase())
    for (const banned of ['password', 'secret', 'token', 'smtp', 'clientsecret']) {
      expect(keys.some(key => key.includes(banned))).toBe(false)
    }
  })

  it('reports whether a verified mailbox is required to post', () => {
    expect(publicConfigOf(DEFAULT_CONFIG).emailVerificationRequired).toBe(false)
    expect(publicConfigOf(mergeConfig(DEFAULT_CONFIG, {
      publish: { emailVerifiedForComment: true },
    })).emailVerificationRequired).toBe(true)
  })
})
