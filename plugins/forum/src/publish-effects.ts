/**
 * The side effects a successful publish leaves behind: the search document and the follower
 * fan-out.
 *
 * Every function here is **best-effort by design**. A published topic that failed to reach the
 * index is still published, and its author must not be told the publish failed because a
 * secondary store was unavailable — acceptance SYS-21 states exactly this. So each call records
 * its failure and returns, and the console can rebuild from the tables afterwards.
 *
 * 一次成功发布留下的副作用：搜索文档与关注者扩散。
 *
 * 这里的每个函数**按设计都是尽力而为**。一条已发布的话题若没能进入索引仍然是已发布的，而作者不该因为她之外的次要存储
 * 不可用就被告知发布失败——验收场景 SYS-21 说的正是这件事。因此每次调用记录失败后返回，运营台事后可以按表重建。
 *
 * @module @veren/forum/publish-effects
 */

import type { DataSource } from '@veren/orm'
import { fanOutToFollowers, type EngageStore } from '@veren/forum-engage'
import type { IndexDocument, SearchIndex } from '@veren/forum-discover'
import { createEngageStore } from './engage-store.ts'
import { createSearchIndex } from './search-index.ts'

/** What one publish produced, for the effects to act on. 一次发布产生的东西，供副作用处理。 */
export interface PublishedFacts {
  readonly topicId: string
  readonly authorId: string
  readonly kind: string
  readonly title: string
  readonly content: string
  readonly tags: readonly string[]
  readonly status: string
}

/**
 * Note one failed side effect without failing the publish.
 *
 * The reason goes to stderr rather than being swallowed: a silent failure here means the index
 * quietly stops tracking new content, which an operator must be able to see.
 * 记录一次失败的副作用，但不让发布失败。原因写进 stderr 而不是被吞掉：这里静默失败意味着索引悄悄停止跟踪新内容，
 * 而运营者必须能看到这件事。
 * @param effect - which effect failed.
 * @param topicId - the topic it was acting on.
 * @param error - what went wrong.
 */
function noteFailure(effect: string, topicId: string, error: unknown): void {
  const reason = error instanceof Error ? error.message : String(error)
  process.stderr.write(`[forum] ${effect} failed for ${topicId}: ${reason}\n`)
}

/**
 * Write the search document for one published topic.
 *
 * Only a `published` topic enters the index: a pending one is not public yet, and indexing it
 * would make it findable before a moderator has seen it.
 * 为一条已发布的话题写搜索文档。只有 `published` 的话题进入索引：待审核的还不公开，索引它会让它在管理者看到之前
 * 就能被搜到。
 * @param source - the open data source.
 * @param facts - what was published.
 */
export async function indexPublished(source: DataSource | undefined, facts: PublishedFacts): Promise<void> {
  if (facts.status !== 'published') return
  if (source === undefined) return
  const index: SearchIndex = createSearchIndex(() => source, () => Date.now())
  const document: IndexDocument = {
    kind: 'topic',
    id: facts.topicId,
    title: facts.title,
    body: facts.content,
    tags: facts.tags,
    publishedAt: Date.now(),
  }
  await index.upsert(document).catch((error: unknown) => { noteFailure('index', facts.topicId, error) })
}

/**
 * Copy one published topic into the feeds of the members who follow its author.
 *
 * Same best-effort rule: a topic whose fan-out failed is still published and still readable.
 * 把一条已发布的话题复制进关注其作者的成员信息流。同样的尽力而为规则：扩散失败的话题仍然已发布、仍然可读。
 * @param source - the open data source.
 * @param facts - what was published.
 */
export async function fanOutPublished(source: DataSource | undefined, facts: PublishedFacts): Promise<void> {
  if (facts.status !== 'published' || source === undefined) return
  const store: EngageStore = createEngageStore(() => source, () => Date.now())
  await fanOutToFollowers({ store, now: () => Date.now() as never }, {
    authorId: facts.authorId as never,
    dataId: facts.topicId,
    dataType: 'topic',
  }).catch((error: unknown) => { noteFailure('fan-out', facts.topicId, error) })
}

/**
 * Run every post-publish effect in sequence.
 *
 * Sequential rather than concurrent so a failure in one does not cancel the other: each step
 * catches its own error, and the publish has already committed by the time this runs.
 * 按顺序运行全部发布后副作用。串行而非并发，使一处失败不会取消另一处：每一步自己捕获错误，而运行到这里时发布已经提交。
 * @param source - the open data source.
 * @param facts - what was published.
 */
export async function runPublishEffects(source: DataSource | undefined, facts: PublishedFacts): Promise<void> {
  await indexPublished(source, facts)
  await fanOutPublished(source, facts)
}
