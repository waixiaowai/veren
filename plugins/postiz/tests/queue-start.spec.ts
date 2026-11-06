/**
 * 交付队列的启动锁：`openDeliverQueue` 必须把队列 start()——只 kick 不 start 会让
 * 所有作业静默停在等待态（真机 E2E 抓到的缺陷，这里做成回归锁）。
 * The queue-start lock: `openDeliverQueue` must start the queue — kicking
 * without starting leaves every job silently waiting (the defect the real-node
 * E2E caught; this is its regression lock).
 * @module @veren/postiz/tests/queue-start.spec
 */
import { describe, expect, it } from 'vitest'
import { openDeliverQueue } from '../src/scheduling/workflows.ts'
import type { DeliveryPayload } from '../src/domain/inputs.ts'
import { fakeDomainStore } from './helpers/fake-storage.ts'
import type { EffectKvTable } from '@veren/effects'

describe('openDeliverQueue', () => {
  it('starts the queue so an enqueued row runs without an external start()', async () => {
    const tables = fakeDomainStore()
    const domain = await tables.open({})
    const table = domain.table('jobs') as unknown as EffectKvTable
    const seen: string[] = []
    const queue = await openDeliverQueue(table, async (payload: DeliveryPayload) => { seen.push(payload.rootPostId) })
    await queue.enqueue('deliver', 'p-1', { rootPostId: 'p-1', stage: 'send' })
    await queue.idle('deliver')
    expect(seen).toEqual(['p-1'])
  })

  it('leaves no waiting row after a successful dispatch', async () => {
    const tables = fakeDomainStore()
    const domain = await tables.open({})
    const table = domain.table('jobs') as unknown as EffectKvTable
    const queue = await openDeliverQueue(table, async () => undefined)
    await queue.enqueue('deliver', 'p-2', { rootPostId: 'p-2', stage: 'send' })
    await queue.idle('deliver')
    expect(queue.pending('deliver')).toBe(false)
  })
})
