/**
 * 组织协作工具面（模型可调）：成员与评论。成员停用不删除、评论锚点失效不丢讨论。
 * The workspace tool face (model-callable): members and comments. A member is
 * disabled rather than deleted; a comment never disappears when its anchor drifts.
 * @module @veren/postiz/tools-workspace
 */
import { defineTool } from '@deepseek-ai/dsh-tools'
import type { MembershipRow } from './store/rows.ts'
import { publicMemberOf, type MemberRole } from './workspace/members.ts'
import type { CommentView } from './workspace/comments.ts'
import type { CommentAnchor } from './workspace/comments.ts'
import { OUTPUT_SCHEMA, canonicalRecord, dataValue, renderValue, toErrorValue } from './tools-shared.ts'

/** 协作工具绑定 / the workspace tool bindings */
export interface WorkspaceToolBindings {
  readonly organizationId: string
  readonly members: () => MembershipRow[]
  readonly invite: (email: string, role: MemberRole) => Promise<{ membership: MembershipRow, mailSent: boolean }>
  readonly setMemberState: (membershipId: string, state: 'ACTIVE' | 'DISABLED') => Promise<MembershipRow>
  readonly comments: (postId: string) => CommentView[]
  readonly addComment: (postId: string, body: string, anchor?: CommentAnchor) => Promise<CommentView>
  readonly resolveComment: (commentId: string, resolved: boolean) => Promise<CommentView>
}

/** 装配协作工具 / assembles the workspace tools */
export function createPostizWorkspaceTools(bindings: WorkspaceToolBindings): Array<ReturnType<typeof defineTool>> {
  return [listMembersTool(bindings), inviteMemberTool(bindings), setMemberStateTool(bindings),
    listCommentsTool(bindings), addCommentTool(bindings), resolveCommentTool(bindings)]
}

/** list_members：列成员 / list_members: lists the members */
function listMembersTool(bindings: WorkspaceToolBindings) {
  return defineTool({
    name: 'list_members',
    description: 'List this organization\'s members with role and state (ACTIVE / DISABLED / INVITED). 停用的成员保留在列表里（设计是"停用而不删除"）。',
    parameters: {},
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async () => {
      try {
        const rows = bindings.members().filter((row) => row.organizationId === bindings.organizationId).map((row) => canonicalRecord(publicMemberOf(row)))
        return dataValue(canonicalRecord({ members: rows }))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/** invite_member：邀请成员（席位不足拒绝、同邮箱冲突） / invite_member: invites a member (seat cap and duplicate email are refused) */
function inviteMemberTool(bindings: WorkspaceToolBindings) {
  return defineTool({
    name: 'invite_member',
    description: 'Invite a member to this organization with a role (ADMIN / USER). 单人套餐会因席位不足被拒绝；同一邮箱已是成员会返回冲突并说明当前状态；邀请邮件发送失败只记录，成员关系已建立。',
    parameters: {
      email: { type: 'string', required: true, description: '受邀者邮箱' },
      role: { type: 'string', description: 'ADMIN 或 USER（缺省 USER）' },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async (args: unknown) => {
      try {
        const input = args as { readonly email: string, readonly role?: string }
        const result = await bindings.invite(input.email, input.role === 'ADMIN' ? 'ADMIN' : 'USER')
        return dataValue(canonicalRecord({ ...publicMemberOf(result.membership), mailSent: result.mailSent }))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/** set_member_state：停用/启用成员 / set_member_state: disables or enables a member */
function setMemberStateTool(bindings: WorkspaceToolBindings) {
  return defineTool({
    name: 'set_member_state',
    description: 'Disable or re-enable one member (a disabled member keeps the row and stops counting against the seat cap). 停用不改历史，也不删除成员关系。',
    parameters: {
      membershipId: { type: 'string', required: true, description: '成员关系 id（list_members 给出）' },
      disabled: { type: 'boolean', required: true, description: 'true=停用，false=重新启用' },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async (args: unknown) => {
      try {
        const input = args as { readonly membershipId: string, readonly disabled: boolean }
        return dataValue(canonicalRecord(publicMemberOf(await bindings.setMemberState(input.membershipId, input.disabled ? 'DISABLED' : 'ACTIVE'))))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/** list_comments：列一个内容的评论（带锚点状态）/ list_comments: lists one content's comments (with anchor states) */
function listCommentsTool(bindings: WorkspaceToolBindings) {
  return defineTool({
    name: 'list_comments',
    description: 'List one content\'s comments with their anchor state: valid (the quoted slice still matches), invalid (the body was rewritten; the comment stays visible and the current slice is given for comparison) or none. 讨论不会因正文改写而丢失。',
    parameters: {
      postId: { type: 'string', required: true, description: '内容 id' },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async (args: unknown) => {
      try {
        const input = args as { readonly postId: string }
        const rows = bindings.comments(input.postId).map(commentView)
        return dataValue(canonicalRecord({ comments: rows }))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/** add_comment：新增评论（可带锚点）/ add_comment: adds a comment (with an optional anchor) */
function addCommentTool(bindings: WorkspaceToolBindings) {
  return defineTool({
    name: 'add_comment',
    description: 'Add one comment on a content, optionally anchored to a body slice (start/end/quote must match the current body). 锚点对不上会直接拒绝，避免记下错位的锚点。',
    parameters: {
      postId: { type: 'string', required: true, description: '内容 id' },
      body: { type: 'string', required: true, description: '评论正文' },
      start: { type: 'number', description: '锚点起点（正文字符偏移）' },
      end: { type: 'number', description: '锚点终点' },
      quote: { type: 'string', description: '锚点引用的正文片段（必须与正文一致）' },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async (args: unknown) => {
      try {
        const input = args as { readonly postId: string, readonly body: string, readonly start?: number, readonly end?: number, readonly quote?: string }
        const anchor = typeof input.start === 'number' && typeof input.end === 'number' && typeof input.quote === 'string'
          ? { start: input.start, end: input.end, quote: input.quote }
          : undefined
        return dataValue(canonicalRecord(commentView(await bindings.addComment(input.postId, input.body, anchor))))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/** resolve_comment：标记评论已解决/未解决 / resolve_comment: marks a comment resolved or unresolved */
function resolveCommentTool(bindings: WorkspaceToolBindings) {
  return defineTool({
    name: 'resolve_comment',
    description: 'Mark one comment resolved or unresolved. 已解决的评论仍在列表里（不删除讨论）。',
    parameters: {
      commentId: { type: 'string', required: true, description: '评论 id' },
      resolved: { type: 'boolean', required: true, description: 'true=已解决，false=重新打开' },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async (args: unknown) => {
      try {
        const input = args as { readonly commentId: string, readonly resolved: boolean }
        return dataValue(canonicalRecord(commentView(await bindings.resolveComment(input.commentId, input.resolved))))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/** 评论视图 → 规范值 / a comment view → the canonical value */
function commentView(view: CommentView): Record<string, unknown> {
  return canonicalRecord({
    id: view.id,
    postId: view.postId,
    body: view.body,
    resolved: view.resolved,
    anchorStatus: view.anchorStatus,
    createdAt: view.createdAt,
    ...(view.anchor === undefined ? {} : { anchor: canonicalRecord({ start: view.anchor.start, end: view.anchor.end, quote: view.anchor.quote }) }),
    ...(view.currentSlice === undefined ? {} : { currentSlice: view.currentSlice }),
  })
}
