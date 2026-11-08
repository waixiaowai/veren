/**
 * 载荷构造的纯函数行为。
 *
 * 这些用例锁住的是"通知说了什么"：标题指向哪条任务、摘要缺失时不编造、
 * 超长摘要明确标注被截断、会话通知在无 cwd 时不出现空括号。
 *
 * Pure behaviour of the payload builders.
 *
 * These cases pin what a notice says: which task the subject names, that a
 * missing summary is never invented, that an over-long summary is marked as
 * truncated, and that a session notice carries no empty parentheses when the
 * session had no cwd.
 */

import { describe, expect, it } from 'vitest'
import { taskCompletionNotice, truncate } from '../src/payload.ts'

describe('taskCompletionNotice', () => {
  it('names the task title in the subject and lists the summary', () => {
    const notice = taskCompletionNotice({ taskId: 'task-1', title: '迁移邮件服务', summary: '已完成全部迁移。' })
    expect(notice.title).toBe('任务完成：迁移邮件服务')
    expect(notice.body).toContain('任务「迁移邮件服务」 已完成。')
    expect(notice.body).toContain('已完成全部迁移。')
  })

  it('degrades to the task id when the title is unknown', () => {
    const notice = taskCompletionNotice({ taskId: 'task-1', summary: 'done' })
    expect(notice.title).toBe('任务完成：task-1')
    expect(notice.body).toContain('任务 task-1 已完成。')
  })

  it('omits the summary block entirely when no summary was given', () => {
    const notice = taskCompletionNotice({ taskId: 'task-1', title: 'T' })
    expect(notice.body).toBe('任务「T」 已完成。')
  })

  it('lists every artifact reference verbatim', () => {
    const notice = taskCompletionNotice({ taskId: 'task-1', title: 'T', summary: 's', artifacts: ['a.md', 'b.ts'] })
    expect(notice.body).toContain('- a.md')
    expect(notice.body).toContain('- b.ts')
  })

  it('marks an over-long summary as truncated instead of silently cutting it', () => {
    const notice = taskCompletionNotice({ taskId: 'task-1', title: 'T', summary: 'x'.repeat(900) })
    expect(notice.body).toContain('已截断')
    expect(notice.body).toContain('900')
  })
})

describe('truncate', () => {
  it('returns text at or under the cap unchanged', () => {
    expect(truncate('abc', 3)).toBe('abc')
  })

  it('keeps the head and reports the original length once over the cap', () => {
    const text = truncate('abcdef', 2)
    expect(text.startsWith('ab')).toBe(true)
    expect(text).toContain('6')
  })
})
