/**
 * Publishing one article.
 *
 * A free function rather than a class method because an article shares the *order* of checks
 * with a topic but none of the topic-specific steps: no category resolution, no vote, no bounty,
 * no tags. Keeping it here lets `create.ts` stay about topics, which is what its name says.
 *
 * 发布一篇文章。写成自由函数而不是类方法，因为文章与话题共享检查的**顺序**，却不共享任何话题专属步骤：没有节点解析、
 * 没有投票、没有悬赏、没有标签。放在这里让 `create.ts` 保持只讲话题，正如它的名字所说。
 *
 * @module @veren/forum-publish/article
 */

import { assertWritable } from '@veren/forum-account'
import type { ConfigService } from '@veren/forum-config'
import { domainError, type ArticleId, type Timestamp } from '@veren/forum-domain'
import type { ModerationGate } from '@veren/forum-trust'
import type { Principal } from '@veren/forum-access'
import type { ArticlePublishOutcome, PublishArticleInput } from './create.ts'
import type { ArticleDraft, PublishStore } from './ports.ts'
import { validateTitle } from './tags.ts'

/** The seams an article publish reads. 一次文章发布读取的接缝。 */
export interface ArticleDeps {
  readonly store: PublishStore
  readonly config: ConfigService
  readonly gate: ModerationGate
}

/**
 * Publish one article: writable, module enabled, shape, gates, then one write.
 *
 * The order is publish.md §4's, unchanged; only the steps are the ones an article has.
 * 发布一篇文章：可写、模块开启、形状、各道闸门、再一次写入。顺序就是 publish.md §4 的顺序，只是步骤换成文章有的那些。
 * @param deps - store, configuration and the moderation gate.
 * @param input - the submission.
 * @returns what was written.
 */
export async function publishArticleThrough(deps: ArticleDeps, input: PublishArticleInput): Promise<ArticlePublishOutcome> {
  assertWritable(input.principal, input.now)
  const snapshot = await deps.config.snapshot()
  if (!snapshot.modules.article) throw domainError('该内容模块已关闭')

  validateTitle(input.title, true)
  if (input.content.trim() === '') throw domainError('正文不能为空', { field: 'content' })

  const admission = await deps.gate.evaluatePublish({
    principal: input.principal as Principal,
    kind: 'article',
    title: input.title,
    content: input.content,
    ip: input.ip,
    now: input.now as number,
  })
  if (admission.decision === 'reject') throw admission.error
  // 与话题一致：审核判定可以让这次发布落入待审核，而待审核不等于失败。
  // Same as a topic: a review decision sends this publish to pendingReview, not a failure.
  const status: 'published' | 'pendingReview' = admission.decision === 'review' ? 'pendingReview' : 'published'

  const facts = await deps.store.publishArticle(articleDraftOf(input, status))
  return { articleId: facts.id, status }
}

/**
 * Assemble the article draft from the submission and the status the gate settled.
 *
 * Split out so the publish function reads as the check order it is, and so this projection can
 * be read on its own when the stored shape changes.
 * 由提交与闸门定下的状态装配文章草稿。拆出来使发布函数读起来就是它本就是的检查顺序，也使得存储形状改变时这份投影可以单独读。
 * @param input - the submission.
 * @param status - the status the moderation gate settled.
 * @returns the draft.
 */
function articleDraftOf(input: PublishArticleInput, status: 'published' | 'pendingReview'): ArticleDraft {
  return {
    id: `a_${Math.random().toString(36).slice(2, 12)}` as ArticleId,
    authorId: input.principal.memberId,
    title: input.title,
    summary: input.summary ?? '',
    content: input.content,
    contentType: input.contentType ?? 'markdown',
    ...input.cover === undefined ? {} : { cover: input.cover },
    ...input.sourceUrl === undefined ? {} : { sourceUrl: input.sourceUrl },
    status,
    at: input.now as Timestamp,
  }
}
