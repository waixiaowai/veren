/**
 * The write-and-act seam: publishing a topic, reacting to one, and searching.
 *
 * One module because the three share one shape of answer — the site's envelope over a
 * small `changed`/`id` payload — and one discipline: a write never throws into React,
 * it answers what happened so the caller can render its own failure.
 *
 * 写入与动作的接缝：发布一条话题、对一条话题表态、以及搜索。
 *
 * 三者放进一个模块，因为它们共享同一种答复——站点信封包着一个小小的 `changed`/`id` 载荷——以及同一条纪律：写入绝不把
 * 异常抛进 React，而是答出发生了什么，让调用方渲染自己的失败。
 *
 * @module @veren/forum-ui/client/api-actions
 */

import { API_PREFIX, type ReadFailure } from './api.ts'
import type { FeedSort } from './toolbar.tsx'

/** What one write answered: taken, or the reason it was not. 一次写入的答复：已生效，或没生效的原因。 */
export type WriteResult =
  | { readonly ok: true, readonly changed: boolean }
  | { readonly ok: false, readonly failure: ReadFailure, readonly message: string }

/** What one publish produced: the new topic's id, or the refusal. 一次发布的产物：新话题的编号，或被拒的理由。 */
export type PublishResult =
  | { readonly ok: true, readonly topicId: string }
  | { readonly ok: false, readonly message: string }

/** One search hit as the site answers it. 站点答复的一条搜索命中。 */
export interface SearchHitView {
  readonly kind: 'topic' | 'article' | 'member'
  readonly id: string
  readonly title: string
  readonly snippet: string
}

/** What one topic publish submits. 一次话题发布提交的内容。 */
export interface TopicDraft {
  readonly kind: 'topic' | 'tweet' | 'qa'
  /** The board the topic lands in; required by the site for discussions and questions. 话题落进的板块；讨论与问答必填。 */
  readonly categoryId: string
  readonly title: string
  readonly content: string
  readonly tags: readonly string[]
  /** 已上传附件的编号，随发布一起提交。 / The uploaded attachments' ids, sent with the publish. */
  readonly attachmentIds?: readonly string[]
}

/** One attachment chosen in the composer, before it is uploaded. 发布页里选中、尚未上传的一个附件。 */
export interface PickedAttachment {
  readonly fileName: string
  readonly contentType: string
  /** The file's bytes, base64-encoded for the JSON body. 文件字节，为 JSON 请求体做 base64 编码。 */
  readonly base64: string
  /** The id the site answered, once uploaded. 上传后站点答复的编号。 */
  readonly attachmentId?: string
}

/**
 * Upload one attachment through the site's own route.
 *
 * The bytes travel base64-encoded inside the JSON body, because the site's mount reads
 * JSON only — the same shape the server's own uploader parses.
 * 走站点自己的路由上传一个附件。
 *
 * 字节以 base64 编码放进 JSON 请求体，因为站点的挂载点只读 JSON——与服务端自己的上传器解析的形状一致。
 * @param fetchImpl - the fetch implementation.
 * @param picked - the file the reader chose.
 * @returns the attachment id, or the refusal.
 */
export async function uploadAttachment(fetchImpl: typeof fetch, picked: PickedAttachment): Promise<{ readonly ok: true, readonly attachmentId: string } | { readonly ok: false, readonly message: string }> {
  try {
    const body = JSON.stringify({ fileName: picked.fileName, contentType: picked.contentType, content: picked.base64 })
    const response = await fetchImpl(`${API_PREFIX}/attachment/upload`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    })
    // 状态先判：401/403 是「成功的响应」，而一个 500 的正文不是信封，解析它只会得到一句空话。
    // Judge the status first: a 401 or 403 is a *successful* response, and a 500's body is
    // not an envelope, so parsing it yields nothing.
    if (!response.ok) return { ok: false, message: await refusalOf(response, '附件没有上传成功。') }
    const envelope = await response.json() as { success: boolean, data?: { id?: string, attachment?: { id?: string } }, message?: string }
    const id = envelope.data?.id ?? envelope.data?.attachment?.id
    if (envelope.success && id !== undefined) return { ok: true, attachmentId: id }
    return { ok: false, message: envelope.message ?? '附件没有上传成功。' }
  } catch {
    return { ok: false, message: '无法连接站点，请检查网络后重试。' }
  }
}

/**
 * The sentence a refused answer deserves.
 *
 * The site's own message is the best one when there is one — it names the reason
 * ("选一个板块" / "标题太短"). A body that is not an envelope at all gets the fallback.
 *
 * 一次被拒绝的答复该得到的那句话。
 *
 * 站点自己的文案是最好的那一句——它说明了原因（「请选择板块」/「标题太短」）。正文根本不是信封时，用兜底的那句。
 *
 * @param response - the refused response.
 * @param fallback - what to say when the body carries no reason.
 * @returns the sentence to show.
 */
async function refusalOf(response: Response, fallback: string): Promise<string> {
  const envelope = await response.json().catch(() => undefined) as { readonly message?: string } | undefined
  return envelope?.message === undefined || envelope.message === '' ? fallback : envelope.message
}

/**
 * Publish one topic through the site's own route.
 * 走站点自己的路由发布一条话题。
 * @param fetchImpl - the fetch implementation.
 * @param draft - what the reader wrote.
 * @returns the new topic's id, or the refusal.
 */
export async function publishTopic(fetchImpl: typeof fetch, draft: TopicDraft): Promise<PublishResult> {
  try {
    const body = JSON.stringify({
      kind: draft.kind,
      categoryId: draft.categoryId,
      title: draft.title,
      content: draft.content,
      tags: [...draft.tags],
      ...draft.attachmentIds === undefined ? {} : { attachmentIds: [...draft.attachmentIds] },
    })
    const response = await fetchImpl(`${API_PREFIX}/topic/create`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    })
    // 状态先判：一次被拒的发布必须说出原因，而不是把错误正文当成信封来解析。
    // Judge the status first: a refused publish must say why, rather than parsing an error
    // body as if it were an envelope.
    if (!response.ok) return { ok: false, message: await refusalOf(response, '发布被拒绝。') }
    const envelope = await response.json() as { success: boolean, data?: { topicId?: string }, message?: string }
    if (envelope.success && envelope.data?.topicId !== undefined) return { ok: true, topicId: envelope.data.topicId }
    return { ok: false, message: envelope.message ?? '发布被拒绝。' }
  } catch {
    return { ok: false, message: '无法连接站点，请检查网络后重试。' }
  }
}

/**
 * React to one topic: like, unlike, favorite or unfavorite.
 * 对一条话题表态：点赞、取消、收藏或取消收藏。
 * @param fetchImpl - the fetch implementation.
 * @param action - which reaction the site's route names.
 * @param topicId - the topic.
 * @returns whether the reaction was taken.
 */
export async function reactTopic(
  fetchImpl: typeof fetch,
  action: 'like/like' | 'like/unlike' | 'favorite/add' | 'favorite/delete',
  topicId: string,
): Promise<WriteResult> {
  try {
    const response = await fetchImpl(`${API_PREFIX}/${action}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ targetKind: 'topic', targetId: topicId }),
    })
    if (response.status === 401) return { ok: false, failure: 'notLogin', message: '登录后即可操作。' }
    const envelope = await response.json() as { success: boolean, data?: { changed?: boolean }, message?: string }
    if (envelope.success) return { ok: true, changed: envelope.data?.changed === true }
    return { ok: false, failure: 'unexpected', message: envelope.message ?? '操作未生效。' }
  } catch {
    return { ok: false, failure: 'network', message: '无法连接站点，请检查网络后重试。' }
  }
}

/**
 * Search the site's published topics.
 * 搜索站点已发布的话题。
 * @param fetchImpl - the fetch implementation.
 * @param keyword - what the reader typed.
 * @returns the hits; empty when the read failed.
 */
export async function searchTopics(fetchImpl: typeof fetch, keyword: string): Promise<readonly SearchHitView[]> {
  if (keyword.trim() === '') return []
  try {
    const query = new URLSearchParams({ q: keyword.trim() })
    const response = await fetchImpl(`${API_PREFIX}/search/topic?${query.toString()}`, { headers: { accept: 'application/json' } })
    if (!response.ok) return []
    // 该路由答的是「信封包一个裸数组」，而 readResult 的信封形态要求对象数据，因此这里就地解析。
    // This route answers an envelope over a bare array; readResult expects object data, so parse here.
    const envelope = await response.json() as { success: boolean, data?: readonly SearchHitView[] }
    return envelope.success ? envelope.data ?? [] : []
  } catch {
    return []
  }
}

/** The sorts the feed offers, re-exported so callers of this module do not need two imports. 流提供的排序，此处再导出以免调用方引两个模块。 */
export type { FeedSort }
