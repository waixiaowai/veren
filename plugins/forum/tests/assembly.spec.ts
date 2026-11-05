/**
 * The assembly contract: the root package wires the sixteen domain packages into one
 * service, and every package is reachable through it.
 *
 * A composition test rather than a unit test, because the thing that can go wrong
 * here is not a rule — every rule already has its own suite — but the wiring: a
 * package that never meets its seam, an export that drifts, or a configuration
 * default that no longer parses.
 *
 * 装配契约：根包把十六个领域包接线成一个服务，且每个包都能经由它到达。
 *
 * 这是组合测试而不是单元测试，因为这里能出错的不是规则——每条规则已有自己的套件——而是接线：某个包从未见到它的接缝、
 * 某个导出漂移，或某个配置默认值不再可解析。
 */

import { describe, expect, it } from 'vitest'
import {
  checkboxOfEveryDesignModule, domainPackages, schemaShape,
} from './assembly-support.ts'

describe('the sixteen domain packages are reachable', () => {
  it('exposes every module the design names', () => {
    const modules = domainPackages()
    expect(Object.keys(modules).sort()).toEqual([
      'access', 'account', 'bootstrap', 'config', 'console', 'discover', 'discuss',
      'domain', 'engage', 'growth', 'http', 'media', 'notify', 'publish', 'store', 'trust',
    ])
  })

  it('still answers for every design module the checklist enumerates', () => {
    const checklist = checkboxOfEveryDesignModule()
    expect(checklist.missing).toEqual([])
    expect(checklist.present).toHaveLength(13)
  })
})

describe('configuration', () => {
  it('resolves every default, so no reader invents a fallback', () => {
    const shape = schemaShape()
    expect(shape.db.dialect).toBe('sqlite')
    expect(shape.db.file).toBe('forum.sqlite')
    expect(shape.upload.driver).toBe('local')
    expect(shape.setupTokenFile).toBe('install-token')
    expect(shape.http).toBe(true)
    expect(shape.remote).toBe(true)
  })
})
