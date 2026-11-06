/**
 * 组织成员与邀请（workspace.md §2–§4，W1/W2）：先判席位、再判重复、最后落库并发信；
 * 发信失败只记录（成员可重发邀请），不回滚成员关系。
 * Members and invitations (workspace.md §2–§4, W1/W2): seats first, duplicates
 * second, persistence and the mail last; a mail failure is only recorded (the
 * admin may resend), never rolling the membership back.
 * @module @veren/postiz/workspace/members
 */
import { randomUUID } from 'node:crypto'
import { DomainError } from '../domain/errors.ts'
import type { PublishingStorage } from '../store/store.ts'
import type { MembershipRow } from '../store/rows.ts'
import type { PlanTier } from '../billing/quota.ts'

/** 每档可容纳的成员数（单人档=1，W1 用它拒绝第二名成员）/ seats per tier (a single-person tier holds one, which is what W1 refuses the second member with) */
export const SEAT_QUOTA: Readonly<Record<PlanTier, number>> = {
  FREE: 1,
  STANDARD: 1,
  TEAM: 10,
  PRO: 20,
  ULTIMATE: 100,
}

/** 角色闭集 / the role closed set */
export type MemberRole = 'SUPERADMIN' | 'ADMIN' | 'USER'

/** 成员面依赖 / the member faces */
export interface MemberFaces {
  readonly store: PublishingStorage
  readonly planOf: (organizationId: string) => PlanTier
  /** 邀请邮件（失败只记录）/ the invitation mail (a failure is only recorded) */
  readonly sendInvitation?: (input: { readonly email: string, readonly organizationId: string, readonly role: MemberRole, readonly membershipId: string }) => Promise<boolean>
  readonly nowUtc: () => string
  readonly newId: () => string
}

/** 邀请结果 / the invitation's result */
export interface InviteResult {
  readonly membership: MembershipRow
  /** 邀请邮件是否送出（false 只表示邮件没发出去，成员关系已经存在）/ whether the invitation mail went out (false means the mail failed; the membership exists either way) */
  readonly mailSent: boolean
}

/**
 * 邀请一名成员：单人档先被席位拒绝（W1）；同邮箱已是成员返回冲突并带其当前状态（W2）；
 * 通过后落 `INVITED` 成员并发邀请信（发信失败只记录）。
 * Invites one member: a single-person tier is refused by the seat check first (W1);
 * an email already in the organization answers a conflict carrying its state (W2);
 * otherwise an `INVITED` membership lands and the invitation mail goes out (a mail
 * failure is only recorded).
 */
export async function inviteMember(
  faces: MemberFaces,
  input: { readonly organizationId: string, readonly email: string, readonly role: MemberRole },
): Promise<InviteResult> {
  const email = input.email.trim().toLowerCase()
  assertSeatAvailable(faces, input.organizationId)
  const existing = faces.store.memberships().find((row) => row.organizationId === input.organizationId && row.email === email)
  if (existing !== undefined) {
    throw new DomainError('VALIDATION_FAILED', { message: `该邮箱已是本组织成员（当前状态：${existing.state}），无需重复邀请` })
  }
  const membership: MembershipRow = {
    membershipId: faces.newId(),
    organizationId: input.organizationId,
    userId: `u-${email}`,
    email,
    role: input.role,
    state: 'INVITED',
    createdAt: faces.nowUtc(),
  }
  await faces.store.putMembership(membership)
  const mailSent = await sendInvitation(faces, membership)
  return { membership, mailSent }
}

/** 席位判定（W1）/ the seat check (W1) */
function assertSeatAvailable(faces: MemberFaces, organizationId: string): void {
  const plan = faces.planOf(organizationId)
  const limit = SEAT_QUOTA[plan]
  /** 已停用的成员不占席位（设计说"停用而不删除"）/ a disabled member holds no seat (the design says "disable, never delete") */
  const used = faces.store.memberships().filter((row) => row.organizationId === organizationId && row.state !== 'DISABLED').length
  if (used < limit) return
  throw new DomainError('QUOTA_EXCEEDED', {
    message: `当前套餐（${plan}）最多 ${limit} 名成员，需要更高套餐才能继续邀请；成员列表未改变`,
  })
}

/** 发邀请信（失败只记录与返回 false）/ sends the invitation mail (a failure is recorded and answers false) */
async function sendInvitation(faces: MemberFaces, membership: MembershipRow): Promise<boolean> {
  if (faces.sendInvitation === undefined) return false
  try {
    return await faces.sendInvitation({
      email: membership.email,
      organizationId: membership.organizationId,
      role: membership.role,
      membershipId: membership.membershipId,
    })
  } catch {
    return false
  }
}

/** 停用或启用成员（设计：可停用而不删除）/ disables or enables a member (the design: disable, never delete) */
export async function setMemberState(
  faces: MemberFaces,
  input: { readonly organizationId: string, readonly membershipId: string, readonly state: 'ACTIVE' | 'DISABLED' },
): Promise<MembershipRow> {
  const row = faces.store.memberships().find((entry) => entry.membershipId === input.membershipId && entry.organizationId === input.organizationId)
  if (row === undefined) throw new DomainError('VALIDATION_FAILED', { message: '找不到该成员' })
  const next: MembershipRow = { ...row, state: input.state, updatedAt: faces.nowUtc() }
  await faces.store.putMembership(next)
  return next
}

/** 成员投影（对外的行）/ the member's outward projection */
export function publicMemberOf(row: MembershipRow): Record<string, string> {
  return {
    membershipId: row.membershipId,
    email: row.email,
    role: row.role,
    state: row.state,
    createdAt: row.createdAt,
    ...(row.updatedAt === undefined ? {} : { updatedAt: row.updatedAt }),
  }
}

/** 缺省 id / the default id */
export function newMembershipId(): string {
  return `mb-${randomUUID()}`
}
