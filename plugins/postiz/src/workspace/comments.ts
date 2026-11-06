/**
 * 内容内评论与锚点（workspace.md 规则 3，W4）：正文被改写导致锚点失配时，
 * 评论保留并把锚点标成失效——讨论永远不因正文变化而丢失。
 * In-content comments and anchors (workspace.md rule 3, W4): when the body was
 * rewritten and an anchor no longer matches, the comment stays and the anchor is
 * marked invalid — a discussion is never lost to a body edit.
 * @module @veren/postiz/workspace/comments
 */
import { randomUUID } from 'node:crypto'
import { DomainError } from '../domain/errors.ts'
import type { PublishingStorage } from '../store/store.ts'
import type { CommentRow } from '../store/rows.ts'

/** 评论锚点 / a comment anchor */
export interface CommentAnchor {
  readonly start: number
  readonly end: number
  /** 评论时的原文片段 / the body slice at comment time */
  readonly quote: string
}

/** 评论面依赖 / the comment faces */
export interface CommentFaces {
  readonly store: PublishingStorage
  readonly nowUtc: () => string
  readonly newId: () => string
}

/** 锚点状态：正文没变（valid）或已失配（invalid，评论仍显示）/ the anchor's state: still matching, or invalid (the comment still shows) */
export type AnchorStatus = 'valid' | 'invalid' | 'none'

/** 评论的对外行：带锚点状态与原文片段 / the comment's outward row: anchor state plus the quoted slice */
export interface CommentView {
  readonly id: string
  readonly postId: string
  readonly body: string
  readonly resolved: boolean
  readonly anchorStatus: AnchorStatus
  readonly createdAt: string
  readonly anchor?: CommentAnchor
  /** 锚点失效时把当前正文对应片段一并给出，便于对照 / when an anchor is invalid, the body text at those offsets, for comparison */
  readonly currentSlice?: string
}

/**
 * 新增一条评论（可选锚点）。锚点必须落在正文范围内且片段与正文一致——
 * 否则直接拒绝，避免一开始就记一个错位的锚点。
 * Adds one comment (with an optional anchor). The anchor must sit inside the body
 * and its quote must match the body — otherwise it is refused, so a mis-aligned
 * anchor is never stored in the first place.
 */
export async function addComment(
  faces: CommentFaces,
  input: { readonly organizationId: string, readonly postId: string, readonly authorUserId: string, readonly body: string, readonly anchor?: CommentAnchor },
): Promise<CommentRow> {
  const post = faces.store.posts().find((row) => row.id === input.postId && row.organizationId === input.organizationId && row.deletedAt === undefined)
  if (post === undefined) throw new DomainError('POST_NOT_FOUND', { message: '找不到该内容' })
  if (input.body.trim().length === 0) throw new DomainError('VALIDATION_FAILED', { message: '评论正文不能为空' })
  const anchor = input.anchor === undefined ? undefined : assertAnchor(post.content, input.anchor)
  const row: CommentRow = {
    id: faces.newId(),
    organizationId: input.organizationId,
    postId: input.postId,
    authorUserId: input.authorUserId,
    body: input.body.slice(0, 4000),
    resolved: false,
    createdAt: faces.nowUtc(),
    ...(anchor === undefined ? {} : { anchor }),
  }
  await faces.store.putComment(row)
  return row
}

/** 锚点校验：范围内且片段一致 / the anchor check: inside the body and the quote matches */
function assertAnchor(content: string, anchor: CommentAnchor): CommentAnchor {
  const start = Math.max(0, Math.trunc(anchor.start))
  const end = Math.min(content.length, Math.trunc(anchor.end))
  if (end <= start) throw new DomainError('VALIDATION_FAILED', { message: '评论锚点范围无效（结束必须大于开始）' })
  const slice = content.slice(start, end)
  if (slice !== anchor.quote) {
    throw new DomainError('VALIDATION_FAILED', { message: '评论锚点与正文不一致（引用片段与正文对不上）' })
  }
  return { start, end, quote: anchor.quote }
}

/** 标记评论已解决/未解决 / marks a comment resolved or unresolved */
export async function resolveComment(
  faces: CommentFaces,
  input: { readonly organizationId: string, readonly commentId: string, readonly resolved: boolean },
): Promise<CommentRow> {
  const row = faces.store.comments().find((entry) => entry.id === input.commentId && entry.organizationId === input.organizationId)
  if (row === undefined) throw new DomainError('VALIDATION_FAILED', { message: '找不到该评论' })
  const next: CommentRow = {
    ...row,
    resolved: input.resolved,
    ...(input.resolved ? { resolvedAt: faces.nowUtc() } : {}),
  }
  await faces.store.putComment(next)
  return next
}

/**
 * 一个内容的评论列表（带锚点状态）。锚点失效的评论照样列出——
 * W4 的判据正是"评论仍可见并标记锚点失效"。
 * The comment list of one content (with anchor states). An invalid anchor still
 * lists — W4's criterion is exactly "the comment stays visible and marked".
 */
export function commentsOf(faces: CommentFaces, organizationId: string, postId: string): CommentView[] {
  const post = faces.store.posts().find((row) => row.id === postId && row.organizationId === organizationId)
  const content = post?.content ?? ''
  return faces.store.comments()
    .filter((row) => row.organizationId === organizationId && row.postId === postId)
    .sort((one, other) => one.createdAt.localeCompare(other.createdAt))
    .map((row) => viewOf(row, content))
}

/** 评论 → 视图 / a comment → its view */
function viewOf(row: CommentRow, content: string): CommentView {
  const status = anchorStatusOf(row.anchor, content)
  const base = {
    id: row.id,
    postId: row.postId,
    body: row.body,
    resolved: row.resolved,
    anchorStatus: status,
    createdAt: row.createdAt,
    ...(row.anchor === undefined ? {} : { anchor: row.anchor }),
  }
  if (status !== 'invalid' || row.anchor === undefined) return base
  return { ...base, currentSlice: content.slice(row.anchor.start, row.anchor.end) }
}

/** 锚点状态：无锚点 / 片段仍一致 / 失配 / the anchor state: none, still matching, or invalid */
export function anchorStatusOf(anchor: CommentAnchor | undefined, content: string): AnchorStatus {
  if (anchor === undefined) return 'none'
  return content.slice(anchor.start, anchor.end) === anchor.quote ? 'valid' : 'invalid'
}

/** 缺省 id / the default id */
export function newCommentId(): string {
  return `cm-${randomUUID()}`
}
