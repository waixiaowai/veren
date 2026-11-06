/**
 * Adjudicating a report: the action `dashboard.userReport.audit` names.
 *
 * The rule existed with the list rule from the start, but only the list was served — an operator
 * could see a queue and resolve nothing in it.
 *
 * 裁决一条举报：`dashboard.userReport.audit` 所指的那个动作。
 *
 * 这条规则与列表规则从一开始就一起存在，但只有列表被服务——运营者能看到一队待办，却无法处理其中任何一条。
 */

import { describe, expect, it } from 'vitest'
import { REPORT_VERDICTS, judgeReport } from '../src/report-audit.ts'

/** One recorded write. 一次被记录的写入。 */
interface Write { readonly patch: Record<string, unknown> }

/**
 * Build a data source whose manager records the write it receives.
 * @param auditStatus - the report's current verdict, or `undefined` when it does not exist.
 * @returns the source and the writes it recorded.
 */
function recording(auditStatus: number | undefined): { readonly source: never, readonly writes: Write[] } {
  const writes: Write[] = []
  const manager = {
    findOne: async () => (auditStatus === undefined ? undefined : { id: 'r-1', audit_status: auditStatus }),
    update: async (_entity: string, _where: unknown, patch: Record<string, unknown>) => { writes.push({ patch }) },
  }
  return { source: { manager } as never, writes }
}

describe('report adjudication', () => {
  it('offers exactly the two verdicts a queue needs', () => {
    // 「已确认」与「已驳回」是两个不同的关闭方式；「待处理」是尚未关闭。布尔值会让第三种状态无处安放。
    // "Confirmed" and "rejected" are two different ways to close; "pending" is not yet closed. A
    // boolean leaves the third state nowhere to live.
    expect([...REPORT_VERDICTS]).toEqual(['confirmed', 'rejected'])
  })

  it('records the verdict, the time and who decided', () => {
    return (async () => {
      const run = recording(0)
      await judgeReport(run.source, 'r-1', 'confirmed', 'u_admin')
      const patch = run.writes[0]?.patch ?? {}
      expect(patch.audit_status, 'confirmed maps to status 1').toBe(1)
      expect(typeof patch.audit_time, 'the time is recorded').toBe('number')
      // 「谁定的」是申诉先问的问题；只写结论会让它无法回答。
      // "Who decided" is what an appeal asks first; recording only the verdict leaves it
      // unanswerable.
      expect(patch.audit_user_id).toBe('u_admin')
    })()
  })

  it('maps rejection to the second status', () => {
    return (async () => {
      const run = recording(0)
      await judgeReport(run.source, 'r-1', 'rejected', 'u_admin')
      expect(run.writes[0]?.patch.audit_status).toBe(2)
    })()
  })

  it('refuses an unknown verdict rather than storing a word nothing reads', () => {
    return (async () => {
      const run = recording(0)
      await expect(judgeReport(run.source, 'r-1', 'maybe', 'u_admin')).rejects.toThrow()
      expect(run.writes).toHaveLength(0)
    })()
  })

  it('refuses a report that was already judged', () => {
    return (async () => {
      // 重复裁决会覆盖第一次的记录，包括是谁定的——因此第二次必须拒绝，而不是覆盖。
      // A repeat would overwrite the first record, including who made it — so the second must be
      // refused rather than applied.
      const run = recording(1)
      await expect(judgeReport(run.source, 'r-1', 'rejected', 'u_admin')).rejects.toThrow()
      expect(run.writes).toHaveLength(0)
    })()
  })

  it('refuses a report that does not exist', () => {
    return (async () => {
      const run = recording(undefined)
      await expect(judgeReport(run.source, 'r-missing', 'confirmed', 'u_admin')).rejects.toThrow()
      expect(run.writes).toHaveLength(0)
    })
  })
})
