/**
 * SYS-16: the search index rebuilds from real tables and finds what it indexed.
 *
 * The scenario is "the index is empty, trigger a rebuild, search finds the history". That
 * is provable here because the rebuild protocol is the real `Reindexer` and the index is
 * the real one over the site's tables — including its rule that only public content is
 * indexed, which is the half worth testing.
 *
 * SYS-16：检索索引从真实表重建，并能找到它索引过的东西。
 *
 * 场景是「索引为空，触发重建，检索能找到历史内容」。这里可证，因为重建协议是真实的 `Reindexer`、索引是站点表上的真实索引——
 * 包括它「只有公开内容进索引」那条规则，那正是值得测的一半。
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DataSource } from '@veren/orm'
import '@veren/orm/driver/sqlite'
import { createAuthEntities, getAuthTables } from '@veren/auth-core'
import { FORUM_ENTITIES } from '@veren/forum-store'
import { Reindexer, search } from '@veren/forum-discover'
import { createSearchIndex } from '../src/search-index.ts'

let source: DataSource
let root: string

/** A log that keeps what was recorded, so a degradation is visible rather than swallowed.
 *  一个记录下内容的日志，使降级可见而不是被吞掉。 */
function log(): { warn: (message: string) => void, warnings: string[] } {
  const warnings: string[] = []
  return { warn: (message: string) => { warnings.push(message) }, warnings }
}

/** One topic row with the fields indexing reads. 一条带索引所需字段的话题行。 */
async function topicRow(overrides: Record<string, unknown> = {}): Promise<void> {
  const now = Date.now()
  await source.manager.insert('Topic', {
    id: 't-1', kind: 'topic', category_id: 'c-general', qa_status: 'unsolved',
    accepted_comment_id: '', solved_at: 0, bounty_score: 0, author_id: 'u_admin',
    title: '如何配置站点', content_type: 'markdown', content: '这是**正文**内容', image_list: '[]',
    hide_content: '', vote_id: '', recommend: false, recommend_time: 0, sticky: false,
    sticky_time: 0, view_count: 0, comment_count: 0, like_count: 0,
    status: 0, last_comment_time: 0, last_comment_user_id: '', ip: '', ip_location: '',
    user_agent: '', create_time: now, update_time: now,
    ...overrides,
  })
}

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'forum-search-'))
  source = new DataSource({
    type: 'sqlite',
    filename: join(root, 'forum.sqlite'),
    entities: [...FORUM_ENTITIES, ...createAuthEntities(getAuthTables({}))],
    synchronize: true,
  })
  await source.initialize()
})

afterEach(async () => {
  await source.destroy()
  rmSync(root, { recursive: true, force: true })
})

describe('SYS-16: rebuild then search', () => {
  it('finds content published before the rebuild, which is the whole point of rebuilding', async () => {
    await topicRow()
    const index = createSearchIndex(() => source, () => Date.now())
    const warnings = log()
    const status = await new Reindexer(index, warnings).rebuild()
    expect(status.error).toBe('')
    expect(status.indexed).toBeGreaterThanOrEqual(1)
    const page = await search(index, warnings, { keyword: '配置' })
    expect(page.items.map(hit => hit.id)).toContain('t-1')
  })

  it('reports its own progress, so the console can show a rebuild that is still running', async () => {
    await topicRow()
    const index = createSearchIndex(() => source, () => Date.now())
    const reindexer = new Reindexer(index, log())
    const status = await reindexer.rebuild()
    expect(status.running).toBe(false)
    expect(status.finishedAt).toBeGreaterThan(0)
    expect(reindexer.current().indexed).toBe(status.indexed)
  })

  it('indexes no soft-deleted row, because the index is a public surface', async () => {
    await topicRow({ id: 't-live' })
    await topicRow({ id: 't-gone', status: 1, title: '已删除的配置' })
    const index = createSearchIndex(() => source, () => Date.now())
    await new Reindexer(index, log()).rebuild()
    const page = await search(index, log(), { keyword: '配置' })
    expect(page.items.map(hit => hit.id)).toEqual(['t-live'])
  })

  it('indexes no pending row either, for the same reason', async () => {
    await topicRow({ id: 't-live' })
    await topicRow({ id: 't-pending', status: 2, title: '待审核的配置' })
    const index = createSearchIndex(() => source, () => Date.now())
    await new Reindexer(index, log()).rebuild()
    const page = await search(index, log(), { keyword: '配置' })
    expect(page.items.map(hit => hit.id)).toEqual(['t-live'])
  })

  it('drops a document that stops being public, rather than leaving a stale hit', async () => {
    await topicRow()
    const index = createSearchIndex(() => source, () => Date.now())
    await new Reindexer(index, log()).rebuild()
    await source.manager.update('Topic', { id: 't-1' }, { status: 1 })
    await new Reindexer(index, log()).rebuild()
    const page = await search(index, log(), { keyword: '配置' })
    expect(page.items).toHaveLength(0)
  })

  it('strips markup from the body, because markup must not be matched', async () => {
    await topicRow()
    const index = createSearchIndex(() => source, () => Date.now())
    await new Reindexer(index, log()).rebuild()
    const page = await search(index, log(), { keyword: '正文' })
    expect(page.items[0]?.snippet).not.toContain('**')
  })

  it('narrows by the category filter the design offers', async () => {
    await topicRow({ id: 't-a', category_id: 'c-general', title: '配置甲' })
    await topicRow({ id: 't-b', category_id: 'c-qa', title: '配置乙' })
    const index = createSearchIndex(() => source, () => Date.now())
    await new Reindexer(index, log()).rebuild()
    const page = await search(index, log(), { keyword: '配置', categoryId: 'c-qa' })
    expect(page.items.map(hit => hit.id)).toEqual(['t-b'])
  })

  it('answers an empty page for an empty keyword rather than everything', async () => {
    await topicRow()
    const index = createSearchIndex(() => source, () => Date.now())
    await new Reindexer(index, log()).rebuild()
    const page = await search(index, log(), { keyword: '' })
    expect(page.items).toHaveLength(0)
  })
})
