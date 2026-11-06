/**
 * The trial report turns the facilitator's CSV into the three acceptance numbers
 * and a verdict, so threshold claims are recomputed rather than retyped.
 *
 * 试跑汇总把主持者的 CSV 变成三个验收数字与结论，阈值声明可复算而不是重抄。
 *
 * @module @veren/economy/tests/trial-report
 */

import { describe, expect, it } from 'vitest'
import {
  aggregateTrial, parseRecordSheet, renderReport, TRIAL_THRESHOLDS,
} from '../scripts/trial-report.mjs'

/** Build a record sheet from per-user rows; `done: 4` fails UT-5. 由逐用户行构造记录表；`done: 4` 表示 UT-5 失败。 */
function sheet(users: Array<{ user: string; done: number; errors: number; seq: number }>): string {
  const lines = ['user,task,completed,errors,seq']
  for (const entry of users) {
    for (const task of ['UT-1', 'UT-2', 'UT-3', 'UT-4', 'UT-5']) {
      const completed = task === 'UT-5' && entry.done === 4 ? 0 : 1
      lines.push(`${entry.user},${task},${String(completed)},${String(entry.errors)},${task === 'UT-1' ? String(entry.seq) : ''}`)
    }
  }
  return `${lines.join('\n')}\n`
}

describe('trial report', () => {
  it('passes five users that meet all three thresholds', () => {
    const rows = [
      { user: 'U1', done: 5, errors: 0, seq: 6 },
      { user: 'U2', done: 5, errors: 1, seq: 6 },
      { user: 'U3', done: 5, errors: 0, seq: 7 },
      { user: 'U4', done: 4, errors: 2, seq: 5 },
      { user: 'U5', done: 5, errors: 0, seq: 7 },
    ]
    const result = aggregateTrial(parseRecordSheet(sheet(rows)))
    expect(result.users).toBe(5)
    expect(result.completion).toBeCloseTo(24 / 25, 5)
    expect(result.errors).toBeCloseTo(15 / 25, 5)
    expect(result.seq).toBeCloseTo(31 / 5, 5)
    expect(result.verdict).toBe('pass')
    expect(result.completion).toBeGreaterThanOrEqual(TRIAL_THRESHOLDS.completion)
    expect(result.errors).toBeLessThanOrEqual(TRIAL_THRESHOLDS.errors)
    expect(result.seq ?? 0).toBeGreaterThanOrEqual(TRIAL_THRESHOLDS.seq)
    expect(renderReport(result)).toContain('| U1 | 5/5 | 100% |')
    expect(renderReport(result)).toContain('判定：**pass**')
  })

  it('fails on completion, errors or SEQ below the design thresholds', () => {
    const lowCompletion = aggregateTrial(parseRecordSheet(sheet([
      { user: 'U1', done: 4, errors: 0, seq: 6 },
      { user: 'U2', done: 4, errors: 0, seq: 6 },
      { user: 'U3', done: 4, errors: 0, seq: 6 },
      { user: 'U4', done: 4, errors: 0, seq: 6 },
      { user: 'U5', done: 4, errors: 0, seq: 6 },
    ])))
    expect(lowCompletion.verdict).toBe('fail')
    const manyErrors = aggregateTrial(parseRecordSheet(sheet([
      { user: 'U1', done: 5, errors: 3, seq: 6 },
      { user: 'U2', done: 5, errors: 3, seq: 6 },
      { user: 'U3', done: 5, errors: 3, seq: 6 },
      { user: 'U4', done: 5, errors: 3, seq: 6 },
      { user: 'U5', done: 5, errors: 3, seq: 6 },
    ])))
    expect(manyErrors.verdict).toBe('fail')
    const lowSeq = aggregateTrial(parseRecordSheet(sheet([
      { user: 'U1', done: 5, errors: 0, seq: 4 },
      { user: 'U2', done: 5, errors: 0, seq: 4 },
      { user: 'U3', done: 5, errors: 0, seq: 4 },
      { user: 'U4', done: 5, errors: 0, seq: 4 },
      { user: 'U5', done: 5, errors: 0, seq: 4 },
    ])))
    expect(lowSeq.verdict).toBe('fail')
  })

  it('never upgrades fewer than five users or a missing task to a pass', () => {
    const threeUsers = aggregateTrial(parseRecordSheet(sheet([
      { user: 'U1', done: 5, errors: 0, seq: 6 },
      { user: 'U2', done: 5, errors: 0, seq: 6 },
      { user: 'U3', done: 5, errors: 0, seq: 6 },
    ])))
    expect(threeUsers.verdict).toBe('partial')
    const missingTask = aggregateTrial(parseRecordSheet(sheet([
      { user: 'U1', done: 5, errors: 0, seq: 6 },
      { user: 'U2', done: 5, errors: 0, seq: 6 },
      { user: 'U3', done: 5, errors: 0, seq: 6 },
      { user: 'U4', done: 5, errors: 0, seq: 6 },
      { user: 'U5', done: 5, errors: 0, seq: 6 },
    ]).replaceAll('UT-5', 'UT-4')))
    expect(missingTask.verdict).toBe('partial')
    expect(missingTask.missingTasks).toEqual(['UT-5'])
  })

  it('rejects malformed sheets instead of guessing', () => {
    expect(() => parseRecordSheet('')).toThrow(/empty/u)
    expect(() => parseRecordSheet('user,task,completed\nU1,UT-1,1\n')).toThrow(/missing the "errors"/u)
    expect(() => parseRecordSheet('user,task,completed,errors\nU1,UT-9,1,0\n')).toThrow(/unknown task/u)
    expect(() => parseRecordSheet('user,task,completed,errors\nU1,UT-1,x,0\n')).toThrow(/not a number/u)
    expect(() => parseRecordSheet('user,task,completed,errors,seq\nU1,UT-1,1,0,9\n')).toThrow(/1–7/u)
  })
})
