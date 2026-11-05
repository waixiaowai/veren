/**
 * Reports, mutes and the audit trail.
 *
 * trust.md's distinguishing rules are what these tests pin: a report never moves
 * content, both verdict directions are legal, a permanent mute needs the stronger
 * code, and the disposition and its audit entry are committed by one call.
 *
 * 举报、禁言与审计记录。
 *
 * 这些用例钉住的是 trust.md 的辨识性规则：举报永不移动内容、两个判定方向都合法、永久禁言需要更强的
 * 权限码、处置与审计由一次调用共同提交。
 */

import { describe, expect, it } from 'vitest'
import type { Principal } from '@veren/forum-access'
import { asMemberId, type MemberId, type OperateLogRecord, type ReportId, type ReportRecord } from './support.ts'
import { judgeReport, muteMember, reportCounts, submitReport, unmuteMember, type ModerationStore } from '../src/index.ts'

const operator = asMemberId('admin')
const target = asMemberId('muted')

/**
 * A principal carrying the given codes.
 * @param permissions - the codes it holds.
 * @param overrides - other traits.
 * @returns the principal.
 */
function principalOf(permissions: readonly string[] = [], overrides: Partial<Principal> = {}): Principal {
  return {
    memberId: operator, nickname: 'admin', status: 'active', forbiddenUntil: 0, observedUntil: 0,
    roles: [], permissions, emailVerified: true, passwordSet: true, ...overrides,
  }
}

/**
 * A store double that records every write and the audit entries it saw.
 * @returns the store plus its logs.
 */
function storeOf(): ModerationStore & {
  readonly reports: Map<string, ReportRecord>
  readonly audits: OperateLogRecord[]
  readonly mutes: { memberId: MemberId; forbiddenUntil: number }[]
} {
  const reports = new Map<string, ReportRecord>()
  const audits: OperateLogRecord[] = []
  const mutes: { memberId: MemberId; forbiddenUntil: number }[] = []
  return {
    reports,
    audits,
    mutes,
    insertReport: async report => { reports.set(report.id, report); return report },
    findReport: async id => reports.get(id),
    updateReport: async (id, patch) => {
      const current = reports.get(id)
      if (current === undefined) throw new Error('report missing')
      const next = { ...current, ...patch }
      reports.set(id, next)
      return next
    },
    muteWithAudit: async (memberId, forbiddenUntil, audit) => {
      mutes.push({ memberId, forbiddenUntil })
      audits.push(audit)
    },
  }
}

describe('submitReport (TR-8)', () => {
  it('stores a pending report and leaves the target untouched', async () => {
    const store = storeOf()
    const report = await submitReport(store, {
      reporterId: asMemberId('reporter'), targetKind: 'comment', targetId: 'c1',
      reason: '  人身攻击  ', now: 1_000,
    })
    expect(report.auditStatus).toBe('pending')
    expect(report.auditTime).toBe(0)
    expect(report.auditUserId).toBeNull()
    expect(report.reason).toBe('人身攻击')
    expect(store.reports.size).toBe(1)
  })

  it('refuses an empty reason rather than storing a blank report', async () => {
    const store = storeOf()
    await expect(submitReport(store, {
      reporterId: asMemberId('reporter'), targetKind: 'topic', targetId: 't1', reason: '   ', now: 1,
    })).rejects.toBeInstanceOf(Error)
    expect(store.reports.size).toBe(0)
  })

  it('refuses an over-long reason', async () => {
    const store = storeOf()
    await expect(submitReport(store, {
      reporterId: asMemberId('r'), targetKind: 'topic', targetId: 't1', reason: 'x'.repeat(501), now: 1,
    })).rejects.toMatchObject({ details: { field: 'reason' } })
  })
})

describe('judgeReport (TR-9)', () => {
  /**
   * File one report into the store.
   * @param store - the store double.
   * @returns the stored report.
   */
  async function filed(store: ReturnType<typeof storeOf>): Promise<ReportRecord> {
    return submitReport(store, {
      reporterId: asMemberId('r'), targetKind: 'topic', targetId: 't1', reason: 'spam', now: 1_000,
    })
  }

  it('accepts a report and stamps who decided and when', async () => {
    const store = storeOf()
    const report = await filed(store)
    const judged = await judgeReport(store, principalOf(['dashboard.userReport.audit']), report.id, 'confirmed', 2_000)
    expect(judged.auditStatus).toBe('confirmed')
    expect(judged.auditTime).toBe(2_000)
    expect(judged.auditUserId).toBe(operator)
  })

  it('refuses an operator without the audit code and leaves the report pending', async () => {
    const store = storeOf()
    const report = await filed(store)
    await expect(judgeReport(store, principalOf([]), report.id, 'confirmed', 2_000))
      .rejects.toMatchObject({ code: 2 })
    expect(store.reports.get(report.id)?.auditStatus).toBe('pending')
  })

  it('allows correcting a verdict in both directions', async () => {
    const store = storeOf()
    const report = await filed(store)
    const admin = principalOf(['dashboard.userReport.audit'])
    await judgeReport(store, admin, report.id, 'confirmed', 2_000)
    expect((await judgeReport(store, admin, report.id, 'rejected', 3_000)).auditStatus).toBe('rejected')
    expect((await judgeReport(store, admin, report.id, 'confirmed', 4_000)).auditStatus).toBe('confirmed')
  })

  it('refuses an unknown report', async () => {
    const store = storeOf()
    await expect(judgeReport(store, principalOf(['dashboard.userReport.audit']), 'rp_nope' as ReportId, 'confirmed', 1))
      .rejects.toBeInstanceOf(Error)
  })
})

describe('muteMember (TR-10, TR-11)', () => {
  it('mutes for a number of days and writes the audit entry in the same call', async () => {
    const store = storeOf()
    await muteMember(store, {
      operator: principalOf(['dashboard.user.forbidden']),
      memberId: target, days: 7, reason: '刷屏', now: 1_000,
    })
    expect(store.mutes).toEqual([{ memberId: target, forbiddenUntil: 1_000 + 7 * 86_400_000 }])
    expect(store.audits).toHaveLength(1)
    expect(store.audits[0]?.opType).toBe('forbidden')
    expect(store.audits[0]?.description).toBe('刷屏')
  })

  it('requires the stronger code for a permanent mute', async () => {
    const store = storeOf()
    await expect(muteMember(store, {
      operator: principalOf(['dashboard.user.forbidden']),
      memberId: target, days: 0, reason: '屡教不改', now: 1_000,
    })).rejects.toMatchObject({ code: 2 })
    expect(store.audits).toHaveLength(0)
  })

  it('lets the stronger code grant a permanent mute, recorded as permanent', async () => {
    const store = storeOf()
    await muteMember(store, {
      operator: principalOf(['dashboard.user.forbiddenForever']),
      memberId: target, days: 0, reason: '屡教不改', now: 1_000,
    })
    expect(store.mutes[0]?.forbiddenUntil).toBe(0)
    expect(store.audits[0]?.opType).toBe('forbidden.forever')
  })

  it('refuses a mute with no reason, because an untraceable ban is forbidden', async () => {
    const store = storeOf()
    await expect(muteMember(store, {
      operator: principalOf(['dashboard.user.forbidden']),
      memberId: target, days: 3, reason: '   ', now: 1_000,
    })).rejects.toMatchObject({ details: { field: 'reason' } })
    expect(store.mutes).toHaveLength(0)
  })

  it('lets the owner mute without holding the code', async () => {
    const store = storeOf()
    await muteMember(store, {
      operator: principalOf([], { roles: ['owner'] }),
      memberId: target, days: 1, reason: '调试', now: 1_000,
    })
    expect(store.mutes).toHaveLength(1)
  })

  it('lifts a mute without error and records it', async () => {
    const store = storeOf()
    await unmuteMember(store, principalOf(['dashboard.user.forbidden']), target, 5_000)
    expect(store.mutes[0]?.forbiddenUntil).toBe(0)
    expect(store.audits[0]?.opType).toBe('unforbidden')
  })
})

describe('reportCounts', () => {
  it('counts reports by verdict for the console summary', () => {
    const base = {
      targetKind: 'topic' as const, targetId: 't', reporterId: asMemberId('r'), reason: 'x',
      auditTime: 0, auditUserId: null, createTime: 0,
    }
    const counts = reportCounts([
      { ...base, id: 'a' as ReportId, auditStatus: 'pending' },
      { ...base, id: 'b' as ReportId, auditStatus: 'pending' },
      { ...base, id: 'c' as ReportId, auditStatus: 'confirmed' },
    ])
    expect(counts).toEqual({ pending: 2, confirmed: 1, rejected: 0 })
  })
})
