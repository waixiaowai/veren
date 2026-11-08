/**
 * skill 正文的纪律断言。
 *
 * 这里不锁措辞（措辞会随打磨变化），只锁**必须存在的事实**：正文必须教会模型
 * 一则收束汇报要写"做成了什么、怎么走的、还差什么"，而不是一句状态；必须告诉它
 * 任务通知已由宿主自动发出、别重复发。这几条一旦丢失，模型就会退回发"会话已结束"
 * 这类只有状态、没有内容的噪音。
 *
 * Discipline assertions over the skill body.
 *
 * Wording is not pinned (it changes as the prose is polished); the facts that
 * must survive are. The body has to teach that a closing report says what got
 * done, how it went, and what is left — not a status line — and that the host
 * already sends task notices, so a second one is a duplicate. Lose either and
 * the model falls back to "session ended", which is state without content.
 */

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/** The packaged skill body. / 打包的技能正文。 */
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const body = readFileSync(join(root, 'assets', 'mail-notifications.md'), 'utf8').toLowerCase()

describe('mail-notifications skill body', () => {
  it('asks for a closing report on what got done, how it went, and what is left', () => {
    expect(body).toContain('what got done')
    expect(body).toContain('how it went')
    expect(body).toContain('what is left')
  })

  it('names a bare status line as the thing not to send', () => {
    expect(body).toContain('session ended')
    expect(body).toContain('noise')
  })

  it('says one report per session, not progress updates', () => {
    expect(body).toContain('one report per session')
    expect(body).toContain('progress updates')
  })

  it('tells the model the host already sends the task-completion notice', () => {
    expect(body).toContain('mail-notify')
    expect(body).toContain('mail-notify:task:')
  })
})
