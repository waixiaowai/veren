/**
 * The error table is the site's contract with every client. These tests pin the
 * numeric codes so a refactor cannot silently renumber one and break a stored
 * role binding or a client branch.
 *
 * 错误表是站点对每个客户端的契约。这些测试钉住数字码，因此重构不可能悄悄改动某个码，
 * 进而破坏已存储的角色绑定或客户端分支。
 */

import { describe, expect, it } from 'vitest'
import {
  asForumError, codeOf, domainError, ERROR_CODES, ForumError, isRetryable, kindOf,
} from '../src/index.ts'

describe('error table', () => {
  it('keeps the codes errors.md prescribes', () => {
    expect(codeOf('ok')).toBe(0)
    expect(codeOf('generic')).toBe(-1)
    expect(codeOf('notLogin')).toBe(1)
    expect(codeOf('noPermission')).toBe(2)
    expect(codeOf('captcha')).toBe(1000)
    expect(codeOf('forbidden')).toBe(1001)
    expect(codeOf('disabled')).toBe(1002)
    expect(codeOf('observing')).toBe(1003)
    expect(codeOf('emailUnverified')).toBe(1004)
  })

  it('round-trips every code back to its kind', () => {
    for (const kind of Object.keys(ERROR_CODES) as Array<keyof typeof ERROR_CODES>) {
      expect(kindOf(codeOf(kind))).toBe(kind)
    }
    expect(kindOf(4242)).toBeUndefined()
  })

  it('marks only conditional failures retryable', () => {
    expect(isRetryable('notLogin')).toBe(true)
    expect(isRetryable('captcha')).toBe(true)
    expect(isRetryable('forbidden')).toBe(true)
    expect(isRetryable('observing')).toBe(true)
    expect(isRetryable('emailUnverified')).toBe(true)
    expect(isRetryable('noPermission')).toBe(false)
    expect(isRetryable('disabled')).toBe(false)
    expect(isRetryable('generic')).toBe(false)
  })
})

describe('ForumError', () => {
  it('carries the numeric code and the kind it came from', () => {
    const error = new ForumError('forbidden', '你已被禁言')
    expect(error.code).toBe(1001)
    expect(error.kind).toBe('forbidden')
    expect(error.retryable).toBe(true)
    expect(error.message).toBe('你已被禁言')
    expect(error).toBeInstanceOf(Error)
  })

  it('exposes structured details without leaking them into the message', () => {
    const error = new ForumError('generic', '标题过长', { field: 'title' })
    expect(error.details.field).toBe('title')
    expect(error.message).toBe('标题过长')
  })

  it('narrows a caught value and refuses to invent one', () => {
    const thrown = domainError('节点类型不匹配')
    expect(asForumError(thrown)).toBe(thrown)
    expect(asForumError(new TypeError('boom'))).toBeUndefined()
    expect(asForumError('plain string')).toBeUndefined()
  })

  it('gives domain rejections the generic code, never a fixed one', () => {
    expect(domainError('任意原因').code).toBe(-1)
  })
})
