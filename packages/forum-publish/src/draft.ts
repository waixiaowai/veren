/**
 * Assembling one topic draft from a submission and the facts the checks resolved.
 *
 * A free function rather than a method because it needs nothing from the service: it runs after
 * every refusal has already happened and nothing here can refuse, so it reads as a projection
 * and not as a step. `create.ts` keeps the check order; this keeps the shape.
 *
 * 由提交与各项检查解出的既成事实装配一条话题草稿。
 *
 * 写成自由函数而不是方法，因为它不需要服务里的任何东西：它在全部拒绝发生之后运行，此处没有任何东西会拒绝，因此它读起来
 * 是一份投影而不是一个步骤。`create.ts` 保留检查顺序，这里保留形状。
 *
 * @module @veren/forum-publish/draft
 */

import type { CategoryId, MemberId, Timestamp } from '@veren/forum-domain'
import type { TopicDraft } from './ports.ts'
import { normalizeTags } from './tags.ts'
import { extractMentionNames } from './create.ts'
import type { PublishInput } from './create.ts'

/** The facts the checks settled, which the draft reads instead of deciding. 检查定下的既成事实，草稿读取它们而不做判断。 */
export interface ResolvedPublish {
  readonly topicId: string
  readonly categoryId: CategoryId
  readonly title: string | undefined
  readonly bounty: number
  readonly status: 'published' | 'pendingReview'
  readonly now: Timestamp
}

/**
 * Project one submission plus its resolved facts onto the stored draft.
 * 把一次提交与其既成事实投影成存储草稿。
 * @param input - the submission.
 * @param resolved - what the checks settled.
 * @returns the draft.
 */
export function topicDraftOf(input: PublishInput, resolved: ResolvedPublish): TopicDraft {
  return {
    id: resolved.topicId as TopicDraft['id'],
    kind: input.kind,
    categoryId: resolved.categoryId,
    authorId: input.principal.memberId as MemberId,
    ...(resolved.title === undefined ? {} : { title: resolved.title }),
    content: input.content,
    contentType: input.contentType ?? (input.kind === 'tweet' ? 'text' : 'markdown'),
    imageList: input.images ?? [],
    ...(input.kind === 'topic' && input.hideContent !== undefined ? { hideContent: input.hideContent } : {}),
    tags: normalizeTags(input.tags ?? []),
    mentioned: extractMentionNames(input.content),
    attachmentIds: input.kind === 'topic' ? (input.attachmentIds ?? []) : [],
    bounty: resolved.bounty,
    status: resolved.status,
    at: resolved.now,
  }
}
