/**
 * The calendar source's read lifecycle.
 *
 * The panel never subscribes by itself: it consumes an injected observable, so the
 * source's own rules are what decide whether a page re-renders. These specs pin those
 * rules — one shared read per commit, a refusal that keeps its code, a refresh that
 * re-reads, and a last unsubscribe that resets the snapshot so a reopened page cannot
 * start on a previous life's rows.
 *
 * 日历源的读取生命周期。
 *
 * 面板自己从不订阅：它消费注入的可观察对象，因此「页面是否重渲染」由源自身的规则决定。这些测试钉住那些
 * 规则——同一个提交共享一次读取、拒绝保留错误码、刷新会重读、最后一个退订会复位快照，使重新打开的页面不会
 * 从上一次生命的行开始。
 */

import { describe, expect, it } from 'vitest'
import { createCalendarCatalog } from '../src/client/catalog.ts'
import type { ApiResult, CalendarView } from '../src/client/types.ts'

/** One row-bearing view, so a read has something to show. 一份带行的视图，让读取有东西可展示。 */
const VIEW: CalendarView = {
  rows: [{
    id: 'post-1', groupId: 'group-1', channelId: 'channel-1', provider: 'mock', state: 'QUEUE',
    publishAtUtc: '2026-11-07T08:30:00Z', content: 'body', inFlight: false,
  }],
  channels: [{ id: 'channel-1', provider: 'mock', name: '主号', state: 'ACTIVE', postingTimes: [] }],
  quota: { plan: 'free', limit: 1, used: 1 },
}

/**
 * Let the source's promise chain settle.
 * @returns a promise resolved after the microtask queue and one macrotask.
 */
function settle(): Promise<void> {
  return new Promise(resolve => { setTimeout(resolve, 0) })
}

describe('createCalendarCatalog / 日历源', () => {
  it('starts loading and publishes the view after the first read', async () => {
    const catalog = createCalendarCatalog({ list: async () => ({ ok: true, value: VIEW }) })
    expect(catalog.source.getSnapshot().status).toBe('loading')
    const stop = catalog.source.subscribe(() => {})
    await settle()
    const snapshot = catalog.source.getSnapshot()
    expect(snapshot.status).toBe('ready')
    expect(snapshot.settled).toBe(true)
    expect(snapshot.view).toBe(VIEW)
    stop()
  })

  it('shares one read between two subscribers', async () => {
    let reads = 0
    const catalog = createCalendarCatalog({
      list: async () => { reads += 1; return { ok: true, value: VIEW } },
    })
    const first = catalog.source.subscribe(() => {})
    const second = catalog.source.subscribe(() => {})
    await settle()
    expect(reads).toBe(1)
    first()
    second()
  })

  it('keeps the gateway code of a refusal', async () => {
    const failure: ApiResult<CalendarView> = { ok: false, error: { code: 'INTERNAL_ERROR', message: '存储不可用' } }
    const catalog = createCalendarCatalog({ list: async () => failure })
    const stop = catalog.source.subscribe(() => {})
    await settle()
    const snapshot = catalog.source.getSnapshot()
    expect(snapshot.status).toBe('error')
    expect(snapshot.settled).toBe(false)
    expect(snapshot.failure).toEqual({ code: 'INTERNAL_ERROR', message: '存储不可用' })
    stop()
  })

  it('re-reads on refresh', async () => {
    let reads = 0
    const catalog = createCalendarCatalog({
      list: async () => { reads += 1; return { ok: true, value: VIEW } },
    })
    const stop = catalog.source.subscribe(() => {})
    await settle()
    catalog.refresh()
    await settle()
    expect(reads).toBe(2)
    stop()
  })

  it('resets the snapshot when the last subscriber leaves', async () => {
    const catalog = createCalendarCatalog({ list: async () => ({ ok: true, value: VIEW }) })
    const stop = catalog.source.subscribe(() => {})
    await settle()
    stop()
    expect(catalog.source.getSnapshot().settled).toBe(false)
    expect(catalog.source.getSnapshot().view).toBeUndefined()
  })
})
