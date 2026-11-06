/**
 * Structural invariants of the conversation layout (2026-11-06 whitespace
 * rework). These are the rules a future edit is most likely to break by
 * accident: the one reading column, the gutter token, the scrollbar lane, and
 * the seam-centred fold handles.
 *
 * Deliberately not a stylesheet snapshot — only the durable geometry contract,
 * so restyling stays cheap while the layout rules stay enforced.
 *
 * 会话布局的结构不变量（2026-11-06 留白改造）。这些是后续修改最容易误伤的规则：唯一的阅读列、
 * 沟槽令牌、滚动条通道，以及居中于接缝的折叠把手。
 *
 * 刻意不做整份样式表快照——只钉住耐久的几何契约，改样式因此保持便宜，布局规则仍然被守住。
 */

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

/** The sheet with comments stripped, so the contract prose can't trip the checks. */
const sheet = readFileSync(join(root, 'src/client/panel.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

/** The declaration body of one top-level rule, or `''` when the selector is gone. */
function bodyOf(selector: string): string {
  const marker = `\n${selector} {`
  const at = sheet.indexOf(marker)
  if (at === -1) return ''
  const start = at + marker.length
  return sheet.slice(start, sheet.indexOf('}', start))
}

describe('conversation layout: one reading column', () => {
  it('declares the column cap and the pane gutter as tokens', () => {
    expect(sheet).toContain('--im-chat-column: 920px;')
    expect(sheet).toContain('--im-chat-gutter: 24px;')
  })

  it('caps and centres the column, and pads the pane with the gutter', () => {
    expect(bodyOf('.im-chat-column')).toMatch(/max-width:\s*var\(--im-chat-column\)/)
    expect(bodyOf('.im-chat-column')).toMatch(/margin:\s*0 auto/)
    expect(bodyOf('.im-rooms-main')).toMatch(/padding:\s*0 var\(--im-chat-gutter\)/)
  })

  it('lets the timeline reserve its scrollbar lane and keeps the message rhythm', () => {
    expect(bodyOf('.im-timeline')).toMatch(/scrollbar-gutter:\s*stable/)
    expect(bodyOf('.im-timeline')).toMatch(/gap:\s*20px/)
    expect(bodyOf('.im-room-rail')).toMatch(/scrollbar-gutter:\s*stable/)
  })
})

describe('conversation layout: seam-centred fold handles', () => {
  it('centres the handle on the seam instead of parking it at the top', () => {
    expect(bodyOf('.im-rail-toggle')).toMatch(/top:\s*50%/)
    expect(bodyOf('.im-rail-toggle')).toMatch(/translate:\s*-50% -50%/)
    expect(bodyOf('.im-rail-toggle')).toMatch(/width:\s*24px/)
    expect(bodyOf('.im-rail-toggle')).toMatch(/height:\s*24px/)
  })
})

describe('conversation layout: workspace switcher', () => {
  it('caps the picker and lifts it above the timeline', () => {
    expect(bodyOf('.im-workspace-menu')).toMatch(/max-height:\s*320px/)
    expect(bodyOf('.im-workspace-menu')).toMatch(/z-index:\s*5/)
  })

  it('ellipsizes the member line in one row', () => {
    expect(bodyOf('.im-room-members')).toMatch(/text-overflow:\s*ellipsis/)
    expect(bodyOf('.im-room-members')).toMatch(/white-space:\s*nowrap/)
  })
})
