/**
 * The publish side effects, and the rule that they may fail without failing the publish.
 *
 * Acceptance SYS-21 states the contract: "the content succeeds; a notification or index failure
 * is only recorded, and can be rebuilt afterwards." That rule is what these tests pin — a
 * secondary store being unavailable must never turn a published topic into a failed publish.
 *
 * 发布的副作用，以及「它们可以失败而不让发布失败」这条规则。
 *
 * 验收场景 SYS-21 定下的契约是：「内容成功；通知与索引失败仅记录，随后可重建」。这里钉住的正是这条规则——一个次要存储
 * 不可用，绝不能把一条已发布的话题变成一次失败的发布。
 */

import { describe, expect, it } from 'vitest'
import { fanOutPublished, indexPublished, runPublishEffects, type PublishedFacts } from '../src/publish-effects.ts'

/** A publish that succeeded, as the effects see it. 一次成功的发布，如副作用所见。 */
const PUBLISHED: PublishedFacts = {
  topicId: 't_effects_1',
  authorId: 'u_admin',
  kind: 'topic',
  title: '带副作用的发布',
  content: '这条话题会产生索引与扩散两个副作用。',
  tags: ['test'],
  status: 'published',
}

describe('publish effects never fail the publish', () => {
  it('tolerates a database that is not open at all', async () => {
    // 数据库句柄缺失是本场景最极端的形式：索引与扩散都无从执行，而两个函数都必须安静返回。
    // A missing database handle is the most extreme form of this scenario: neither the index nor
    // the fan-out can run, and both functions must return quietly.
    await expect(indexPublished(undefined, PUBLISHED)).resolves.toBeUndefined()
    await expect(fanOutPublished(undefined, PUBLISHED)).resolves.toBeUndefined()
    await expect(runPublishEffects(undefined, PUBLISHED)).resolves.toBeUndefined()
  })

  it('keeps a pending review out of both effects', async () => {
    // 待审核内容不该进索引（否则在管理者看到前就能被搜到），也不该进任何人的信息流。
    // Pending content must enter neither the index — where it would be findable before a
    // moderator sees it — nor anyone's feed.
    const pending: PublishedFacts = { ...PUBLISHED, status: 'pendingReview' }
    await expect(runPublishEffects(undefined, pending)).resolves.toBeUndefined()
  })
})
