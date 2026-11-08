/**
 * 批量已读：两种范围、幂等、以及与归档状态的独立性。
 *
 * 这些用例锁住契约——"选定这些"只动这些，"全部"只动未读，重复执行不写任何东西，
 * 且一次批量已读绝不顺带改动归档状态（读与归档是彼此独立的两个标志）。
 *
 * Bulk mark-read: both scopes, idempotency, and independence from the archived
 * flag.
 *
 * These cases pin the contract: "these ids" touches only those, "all" touches
 * only unread messages, a repeat writes nothing, and a bulk read never moves
 * the archived flag — read and archived are independent.
 */

import { describe, expect, it } from 'vitest'
import { MailService } from '../src/service.ts'
import { inAppProvider } from '../src/providers.ts'
import { fakeDomain, fakeStore, messageFixture } from './fixtures.ts'
import type { ChannelKind } from '../src/types.ts'
import type { ChannelProvider } from '../src/deliver.ts'
import type { MessageRecord } from '../src/types.ts'

/**
 * 一个跑在内存存储上的服务。
 * A service over an in-memory store.
 *
 * @returns 服务与它读取的存储 / the service and the store it reads
 */
function service(): { mail: MailService; store: ReturnType<typeof fakeStore> } {
  const store = fakeStore(fakeDomain())
  const providers = new Map<ChannelKind, ChannelProvider>([['in_app', inAppProvider]])
  return { mail: new MailService(store, providers), store }
}

/**
 * 写入一批消息。
 * Persist a batch of messages.
 *
 * @param store - the store to write into / 要写入的存储
 * @param records - the messages / 消息
 */
async function seed(store: ReturnType<typeof fakeStore>, records: readonly MessageRecord[]): Promise<void> {
  for (const record of records) await store.putMessage(record)
}

/**
 * 一张 id → 已读状态的快照，便于整表断言。
 * An id → read-state snapshot, convenient for whole-table assertions.
 *
 * @param records - the messages / 消息
 * @returns the read state by id / 按 id 的已读状态
 */
function readStates(records: readonly MessageRecord[]): Record<string, boolean> {
  return Object.fromEntries(records.map((record) => [record.messageId, record.read]))
}

describe('markRead', () => {
  it('marks every unread message read when no list is given', async () => {
    const { mail, store } = service()
    await seed(store, [
      messageFixture({ messageId: 'a' as MessageRecord['messageId'] }),
      messageFixture({ messageId: 'b' as MessageRecord['messageId'] }),
    ])
    const result = await mail.markRead({})
    expect(result.marked).toBe(2)
    expect(readStates(result.messages.map((view) => ({ ...view, messageId: view.messageId } as MessageRecord))))
      .toEqual({ a: true, b: true })
  })

  it('marks only the listed ids', async () => {
    const { mail, store } = service()
    await seed(store, [
      messageFixture({ messageId: 'a' as MessageRecord['messageId'] }),
      messageFixture({ messageId: 'b' as MessageRecord['messageId'] }),
      messageFixture({ messageId: 'c' as MessageRecord['messageId'] }),
    ])
    const result = await mail.markRead({ messageIds: ['a', 'c'] })
    expect(result.marked).toBe(2)
    const byId = Object.fromEntries(result.messages.map((view) => [view.messageId, view.read]))
    expect(byId).toEqual({ a: true, b: false, c: true })
  })

  it('writes nothing on a repeat, because an already-read message is left alone', async () => {
    const { mail, store } = service()
    await seed(store, [messageFixture({ messageId: 'a' as MessageRecord['messageId'] })])
    await mail.markRead({})
    const again = await mail.markRead({})
    expect(again.marked).toBe(0)
  })

  it('marks an empty selection as zero rather than sweeping the inbox', async () => {
    // 空数组表示"什么都没选"，绝不能退化成"全部"。缺省才是全部。
    // An empty array means "nothing selected" and must never degrade to "all"; only an absent list means all.
    const { mail, store } = service()
    await seed(store, [messageFixture({ messageId: 'a' as MessageRecord['messageId'] })])
    const result = await mail.markRead({ messageIds: [] })
    expect(result.marked).toBe(0)
    expect(result.messages[0]?.read).toBe(false)
  })

  it('ignores ids that do not exist instead of failing the sweep', async () => {
    const { mail, store } = service()
    await seed(store, [messageFixture({ messageId: 'a' as MessageRecord['messageId'] })])
    const result = await mail.markRead({ messageIds: ['a', 'nope'] })
    expect(result.marked).toBe(1)
  })

  it('marks an archived unread message read without unarchiving it', async () => {
    // 读与归档是两个独立标志：批量已读不碰归档。
    // Read and archived are independent flags: a bulk read does not touch archiving.
    const { mail, store } = service()
    await seed(store, [messageFixture({ messageId: 'a' as MessageRecord['messageId'], archived: true })])
    const result = await mail.markRead({})
    expect(result.messages[0]?.read).toBe(true)
    expect(result.messages[0]?.archived).toBe(true)
  })

  it('also sets seen, so a read message is never left "seen but unread"', async () => {
    const { mail, store } = service()
    await seed(store, [messageFixture({ messageId: 'a' as MessageRecord['messageId'] })])
    const result = await mail.markRead({})
    expect(result.messages[0]?.seen).toBe(true)
  })

  it('returns the refreshed inbox so the panel can repaint from one answer', async () => {
    const { mail, store } = service()
    await seed(store, [
      messageFixture({ messageId: 'a' as MessageRecord['messageId'] }),
      messageFixture({ messageId: 'b' as MessageRecord['messageId'] }),
    ])
    const result = await mail.markRead({})
    expect(result.messages).toHaveLength(2)
    expect(result.messages.every((view) => view.read)).toBe(true)
  })
})
