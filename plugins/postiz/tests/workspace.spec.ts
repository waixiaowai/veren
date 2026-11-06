/**
 * 组织协作的验收锁（workspace.md W1/W2/W4）：单人档拒绝第二名成员且列表不变、
 * 同邮箱再次邀请返回冲突并带当前状态、正文改写后评论仍在但锚点标记失效。
 * Acceptance locks for the workspace (workspace.md W1/W2/W4): a single-person tier
 * refuses a second member and the list stays unchanged; a duplicate email answers a
 * conflict carrying its state; after a body rewrite the comment stays and its
 * anchor is marked invalid.
 * @module @veren/postiz/tests/workspace.spec
 */
import { describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { PublishingStorage } from '../src/store/store.ts'
import { fakeDomainStore } from './helpers/fake-storage.ts'
import { inviteMember, SEAT_QUOTA, setMemberState, type MemberFaces } from '../src/workspace/members.ts'
import { addComment, anchorStatusOf, commentsOf, resolveComment, type CommentFaces } from '../src/workspace/comments.ts'
import type { PlanTier } from '../src/billing/quota.ts'
import { FIXED_NOW } from './helpers/rig.ts'

/** 造一套协作装备 / builds the workspace rig */
async function rigOf(plan: PlanTier = 'FREE') {
  const tables = fakeDomainStore()
  const ctx = {
    storageDomain: { get: () => undefined, open: tables.open },
    logger: { info: () => undefined, warn: () => undefined },
  } as unknown as Context
  const storage = new PublishingStorage()
  await storage.open(ctx)
  let counter = 0
  const mails: Array<{ email: string, membershipId: string }> = []
  const memberFaces: MemberFaces = {
    store: storage,
    planOf: () => plan,
    nowUtc: () => FIXED_NOW,
    newId: () => `mb-${String(++counter)}`,
    sendInvitation: async (input) => { mails.push({ email: input.email, membershipId: input.membershipId }); return true },
  }
  const commentFaces: CommentFaces = {
    store: storage,
    nowUtc: () => FIXED_NOW,
    newId: () => `cm-${String(++counter)}`,
  }
  return { storage, memberFaces, commentFaces, mails }
}

/** 播一条内容（带正文）/ seeds one content with a body */
async function seedPost(storage: PublishingStorage, content = '今天发布的内容正文，含一个可评论的片段。'): Promise<void> {
  await storage.putPost({
    id: 'p-1', organizationId: 'main', state: 'DRAFT', publishAtUtc: FIXED_NOW, integrationId: 'int-a',
    providerIdentifier: 'mock', groupId: 'g-1', content, delayMinutes: 0, media: [], tags: [],
    creationMethod: 'WEB', approval: 'NO', createdAt: FIXED_NOW,
  })
  await storage.putMembership({
    membershipId: 'mb-owner', organizationId: 'main', userId: 'u-owner', email: 'owner@example.test',
    role: 'ADMIN', state: 'ACTIVE', createdAt: FIXED_NOW,
  })
}

describe('W1 seat cap', () => {
  it('refuses a second member on a single-person tier and leaves the list unchanged', async () => {
    const { storage, memberFaces } = await rigOf('FREE')
    await seedPost(storage)
    expect(SEAT_QUOTA.FREE).toBe(1)
    const before = storage.memberships().length
    await expect(inviteMember(memberFaces, { organizationId: 'main', email: 'second@example.test', role: 'USER' }))
      .rejects.toMatchObject({ code: 'QUOTA_EXCEEDED' })
    expect(storage.memberships().length).toBe(before)
    expect(storage.memberships().some((row) => row.email === 'second@example.test')).toBe(false)
  })

  it('allows the invite on a team tier and sends the invitation mail', async () => {
    const { storage, memberFaces, mails } = await rigOf('TEAM')
    await seedPost(storage)
    const result = await inviteMember(memberFaces, { organizationId: 'main', email: 'new@example.test', role: 'USER' })
    expect(result.mailSent).toBe(true)
    expect(storage.memberships()).toHaveLength(2)
    expect(mails[0]?.email).toBe('new@example.test')
  })

  it('a disabled member stops holding a seat', async () => {
    const { storage, memberFaces } = await rigOf('STANDARD')
    await seedPost(storage)
    await setMemberState(memberFaces, { organizationId: 'main', membershipId: 'mb-owner', state: 'DISABLED' })
    await expect(inviteMember(memberFaces, { organizationId: 'main', email: 'replacement@example.test', role: 'USER' })).resolves.toBeDefined()
  })
})

describe('W2 duplicate invitation', () => {
  it('answers a conflict carrying the current state and adds no second row', async () => {
    const { storage, memberFaces } = await rigOf('TEAM')
    await seedPost(storage)
    await inviteMember(memberFaces, { organizationId: 'main', email: 'dup@example.test', role: 'USER' })
    await expect(inviteMember(memberFaces, { organizationId: 'main', email: 'DUP@example.test', role: 'ADMIN' }))
      .rejects.toThrow(/当前状态：INVITED/)
    expect(storage.memberships().filter((row) => row.email === 'dup@example.test')).toHaveLength(1)
  })
})

describe('W4 comment anchors', () => {
  it('keeps the comment visible but marks the anchor invalid after a body rewrite', async () => {
    const { storage, commentFaces } = await rigOf('TEAM')
    await seedPost(storage)
    const content = storage.posts()[0]?.content ?? ''
    const quote = content.slice(0, 4)
    const comment = await addComment(commentFaces, {
      organizationId: 'main', postId: 'p-1', authorUserId: 'u-owner', body: '这里要改一下',
      anchor: { start: 0, end: 4, quote },
    })
    expect(commentsOf(commentFaces, 'main', 'p-1')[0]?.anchorStatus).toBe('valid')
    /** 正文被改写：锚点片段对不上 / the body is rewritten: the quoted slice no longer matches */
    await storage.putPost({ ...storage.posts()[0]!, content: '完全不同的新正文' })
    const view = commentsOf(commentFaces, 'main', 'p-1')[0]
    expect(view?.id).toBe(comment.id)
    expect(view?.anchorStatus).toBe('invalid')
    expect(view?.currentSlice).toBeDefined()
    expect(view?.body).toBe('这里要改一下')
  })

  it('refuses an anchor whose quote does not match the body', async () => {
    const { storage, commentFaces } = await rigOf('TEAM')
    await seedPost(storage)
    await expect(addComment(commentFaces, {
      organizationId: 'main', postId: 'p-1', authorUserId: 'u-owner', body: 'x',
      anchor: { start: 0, end: 4, quote: '不存在的片段' },
    })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
  })

  it('answers none for an anchor-less comment and supports resolving', async () => {
    const { storage, commentFaces } = await rigOf('TEAM')
    await seedPost(storage)
    const row = await addComment(commentFaces, { organizationId: 'main', postId: 'p-1', authorUserId: 'u-owner', body: '整体意见' })
    expect(commentsOf(commentFaces, 'main', 'p-1')[0]?.anchorStatus).toBe('none')
    await resolveComment(commentFaces, { organizationId: 'main', commentId: row.id, resolved: true })
    expect(commentsOf(commentFaces, 'main', 'p-1')[0]?.resolved).toBe(true)
    expect(anchorStatusOf(undefined, 'anything')).toBe('none')
  })

  it('refuses a comment on another organization’s content', async () => {
    const { storage, commentFaces } = await rigOf('TEAM')
    await seedPost(storage)
    await expect(addComment(commentFaces, { organizationId: 'other', postId: 'p-1', authorUserId: 'u-x', body: 'x' }))
      .rejects.toMatchObject({ code: 'POST_NOT_FOUND' })
  })
})
