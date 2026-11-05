/**
 * bootstrap.md's acceptance table, one case per row: an uninstalled site refuses
 * every business route with 428, a correct token on an empty database installs and
 * leaves its owner able to sign in, a wrong token writes nothing, a non-empty
 * database is refused, a weak password is refused *before* the database is touched,
 * a repeat install is refused, a failed migration can be retried, and the token
 * file is gone once installation finishes.
 *
 * bootstrap.md 的验收表，每行一个用例：未安装站点以 428 拒绝每条业务路由、正确口令加空库安装成功且站长可登录、
 * 错误口令什么都不写、非空库被拒、弱密码在碰数据库**之前**被拒、重复安装被拒、失败的迁移可重试、安装完成后口令文件
 * 已删除。
 */

import { describe, expect, it } from 'vitest'
import { asMemberId } from './support.ts'
import {
  ensureSetupToken, Installer, installRequiredBody, INSTALL_REQUIRED_STATUS, isInstallPath,
  mayPassInstallGate, mintSetupToken, OWNER_PASSWORD_MIN_CHARS, timingSafeEqual,
  type BootstrapDeps, type BootstrapStore, type InstallInput, type MigrationMark, type SetupTokenFile,
} from '../src/index.ts'

/**
 * A store double that records every write and can be told to fail.
 * @param options - the starting state.
 * @returns the store plus its write log.
 */
function storeOf(options: { installed?: boolean; hasTables?: boolean; failMigrate?: boolean } = {}) {
  const writes: string[] = []
  let installed = options.installed ?? false
  let tables = options.hasTables ?? false
  let migrations: MigrationMark[] = []
  const store: BootstrapStore = {
    isInstalled: async () => installed,
    markInstalled: async () => { installed = true; writes.push('markInstalled') },
    hasTables: async () => tables,
    assertReachable: async () => { writes.push('reachable') },
    migrate: async () => {
      writes.push('migrate')
      if (options.failMigrate === true) throw new Error('migration failed')
      migrations = [{ version: '0001', success: true, errorInfo: '', retryCount: 0, at: 1 }]
      return migrations
    },
    migrations: async () => migrations,
    seed: async () => { writes.push('seed') },
    createOwner: async () => { writes.push('owner'); return asMemberId('u-owner') },
    createWelcomeTopic: async () => { writes.push('welcome'); return 't-welcome' },
  }
  return { store, writes, installed: () => installed, markTables: (value: boolean) => { tables = value } }
}

/**
 * A token file double.
 * @param token - the token to start with, or `undefined` for "no file".
 * @returns the file plus its state.
 */
function tokenFileOf(token: string | undefined) {
  let current = token
  const file: SetupTokenFile = {
    read: async () => current,
    create: async () => { current = mintSetupToken(); return current },
    remove: async () => { current = undefined },
  }
  return { file, present: () => current !== undefined, value: () => current }
}

/**
 * Build the deps.
 * @param store - the store double.
 * @param file - the token file double.
 * @returns the dependencies.
 */
function depsOf(store: BootstrapStore, file: SetupTokenFile): BootstrapDeps {
  return {
    store,
    tokenFile: file,
    now: () => 1_000,
    mintToken: mintSetupToken,
    builtin: { dbType: 'sqlite', mysql: false },
  }
}

/** A submission that would otherwise succeed. 否则会成功的安装请求。 */
const TOKEN = 'a'.repeat(64)

/**
 * Build an install input.
 * @param overrides - fields to override.
 * @returns the input.
 */
function inputOf(overrides: Partial<InstallInput> = {}): InstallInput {
  return {
    siteTitle: '我的社区', siteDescription: '一个自托管社区', baseURL: 'https://bbs.example.com',
    dbConfig: { type: 'sqlite' }, username: 'admin', password: 'correct-horse', avatar: '',
    language: 'zh-CN', setupToken: TOKEN, ...overrides,
  }
}

describe('install gate (BT-1)', () => {
  it('refuses a business route before installation', () => {
    expect(mayPassInstallGate(false, '/api/topic/topics')).toBe(false)
  })

  it('lets the installer paths through before installation', () => {
    for (const path of ['/api/install/status', '/api/install/install', '/api/config/configs', '/api/user/current']) {
      expect(mayPassInstallGate(false, path)).toBe(true)
    }
  })

  it('strips the query string before matching', () => {
    expect(isInstallPath('/api/install/status?x=1')).toBe(true)
  })

  it('does not let a look-alike prefix through', () => {
    expect(isInstallPath('/api/installer-anything')).toBe(false)
    expect(isInstallPath('/api/topics')).toBe(false)
  })

  it('lets everything through once installed', () => {
    expect(mayPassInstallGate(true, '/api/topic/topics')).toBe(true)
  })

  it('answers 428 with the site envelope', () => {
    const body = installRequiredBody()
    expect(INSTALL_REQUIRED_STATUS).toBe(428)
    expect(body).toEqual({ success: false, data: null, message: '站点尚未安装', errorCode: -1 })
  })
})

describe('install (BT-2)', () => {
  it('runs every step in order and reports the owner', async () => {
    const { store, writes } = storeOf()
    const installer = new Installer(depsOf(store, tokenFileOf(TOKEN).file))
    const ownerId = await installer.install(inputOf())
    expect(ownerId).toBe('u-owner')
    expect(writes).toEqual(['reachable', 'migrate', 'seed', 'owner', 'welcome', 'markInstalled'])
  })

  it('reports the install status before and after', async () => {
    const box = storeOf()
    const installer = new Installer(depsOf(box.store, tokenFileOf(TOKEN).file))
    expect((await installer.status()).installed).toBe(false)
    await installer.install(inputOf())
    expect((await installer.status()).installed).toBe(true)
  })

  it('deletes the token file once installation finishes (BT-8)', async () => {
    const { store } = storeOf()
    const tokens = tokenFileOf(TOKEN)
    await new Installer(depsOf(store, tokens.file)).install(inputOf())
    expect(tokens.present()).toBe(false)
  })
})

describe('refusals (BT-3, BT-4, BT-5, BT-6)', () => {
  it('refuses a wrong token and writes nothing (BT-3)', async () => {
    const { store, writes } = storeOf()
    await expect(new Installer(depsOf(store, tokenFileOf(TOKEN).file)).install(inputOf({ setupToken: 'b'.repeat(64) })))
      .rejects.toThrowError()
    expect(writes).toEqual([])
  })

  it('refuses when the token file is gone', async () => {
    const { store, writes } = storeOf()
    await expect(new Installer(depsOf(store, tokenFileOf(undefined).file)).install(inputOf()))
      .rejects.toThrowError()
    expect(writes).toEqual([])
  })

  it('refuses a non-empty database (BT-4)', async () => {
    const { store, writes } = storeOf({ hasTables: true })
    await expect(new Installer(depsOf(store, tokenFileOf(TOKEN).file)).install(inputOf()))
      .rejects.toThrowError()
    expect(writes).toEqual(['reachable'])
  })

  it('refuses a weak password before touching the database (BT-5)', async () => {
    const { store, writes } = storeOf()
    await expect(new Installer(depsOf(store, tokenFileOf(TOKEN).file)).install(inputOf({ password: 'short' })))
      .rejects.toMatchObject({ details: { field: 'password' } })
    expect(writes).toEqual([])
  })

  it('refuses a repeat install (BT-6)', async () => {
    const { store } = storeOf({ installed: true })
    const installer = new Installer(depsOf(store, tokenFileOf(TOKEN).file))
    expect(() => installer.assertNotInstalled(true)).toThrowError()
    expect(() => installer.assertNotInstalled(false)).not.toThrow()
  })

  it('refuses an empty site title', async () => {
    const { store, writes } = storeOf()
    await expect(new Installer(depsOf(store, tokenFileOf(TOKEN).file)).install(inputOf({ siteTitle: '  ' })))
      .rejects.toMatchObject({ details: { field: 'siteTitle' } })
    expect(writes).toEqual([])
  })

  it('refuses a site address that is not http or https', async () => {
    const { store } = storeOf()
    await expect(new Installer(depsOf(store, tokenFileOf(TOKEN).file)).install(inputOf({ baseURL: 'javascript:x' })))
      .rejects.toMatchObject({ details: { field: 'baseURL' } })
  })
})

describe('retry (BT-7)', () => {
  it('keeps the token file when a migration fails, so the operator can retry', async () => {
    const { store } = storeOf({ failMigrate: true })
    const tokens = tokenFileOf(TOKEN)
    const installer = new Installer(depsOf(store, tokens.file))
    await expect(installer.install(inputOf())).rejects.toThrowError()
    expect(tokens.present()).toBe(true)
  })

  it('does not write the installed marker when a migration fails', async () => {
    const box = storeOf({ failMigrate: true })
    await expect(new Installer(depsOf(box.store, tokenFileOf(TOKEN).file)).install(inputOf())).rejects.toThrowError()
    expect(box.installed()).toBe(false)
  })
})

describe('ensureSetupToken (BT-8)', () => {
  it('creates a token when none exists', async () => {
    const tokens = tokenFileOf(undefined)
    const token = await ensureSetupToken(depsOf(storeOf().store, tokens.file))
    expect(token).toHaveLength(64)
    expect(tokens.value()).toBe(token)
  })

  it('reuses the existing token on a later start', async () => {
    const tokens = tokenFileOf(TOKEN)
    expect(await ensureSetupToken(depsOf(storeOf().store, tokens.file))).toBe(TOKEN)
  })
})

describe('mintSetupToken', () => {
  it('produces 64 lowercase hex characters', () => {
    const token = mintSetupToken()
    expect(token).toMatch(/^[0-9a-f]{64}$/u)
  })

  it('produces a different token each time', () => {
    expect(mintSetupToken()).not.toBe(mintSetupToken())
  })
})

describe('timingSafeEqual', () => {
  it('accepts identical strings', () => {
    expect(timingSafeEqual('abc', 'abc')).toBe(true)
  })

  it('refuses different strings of the same length', () => {
    expect(timingSafeEqual('abc', 'abd')).toBe(false)
  })

  it('refuses different lengths without comparing content', () => {
    expect(timingSafeEqual('abc', 'abcd')).toBe(false)
  })
})

describe('password policy constants', () => {
  it('accepts exactly the minimum length', async () => {
    const { store } = storeOf()
    const password = 'x'.repeat(OWNER_PASSWORD_MIN_CHARS)
    await expect(new Installer(depsOf(store, tokenFileOf(TOKEN).file)).install(inputOf({ password })))
      .resolves.toBeTruthy()
  })
})
