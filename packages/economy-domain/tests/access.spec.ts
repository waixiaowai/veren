/**
 * Permission predicates are the only place a "may this actor" question is
 * answered, so these specs pin the two ways the economy is most often attacked:
 * a claimant reviewing its own delivery, and a second person of the same
 * controller laundering a self-deal.
 *
 * 权限谓词是回答「该执行者能否」的唯一位置，因此这些用例钉住经济系统最常被攻击的两种方式：
 * 接取者验收自己的交付，以及同一控制主体下的第二个人洗白自交易。
 */

import { describe, expect, it } from 'vitest'
import {
  allowanceDecision, canCancelQuest, canDeliver, canEditQuest, canMountSkill, isConflictedReviewer,
  licenseUsable, sameController,
} from '../src/index.ts'
import type { LicenseFacts, Party, QuestFacts } from '../src/index.ts'

/** The publisher, controlling its own person. 发布者，控制自己的人。 */
const publisher: Party = { personId: 'person_publisher' as Party['personId'], controllerId: 'ctrl_a' as Party['controllerId'] }

/** The claimant, an unrelated controller. 接取者，无关控制主体。 */
const claimant: Party = { personId: 'person_claimant' as Party['personId'], controllerId: 'ctrl_b' as Party['controllerId'] }

/** A reviewer sibling of the publisher: same controller, different person. 发布者的兄弟审核者：同控制主体、不同人。 */
const sibling: Party = { personId: 'person_sibling' as Party['personId'], controllerId: 'ctrl_a' as Party['controllerId'] }

/** An independent reviewer. 独立审核者。 */
const outsider: Party = { personId: 'person_outsider' as Party['personId'], controllerId: 'ctrl_c' as Party['controllerId'] }

/** The quest facts used by the permission cases. 权限用例使用的任务事实。 */
const claimedQuest: QuestFacts = {
  publisherId: publisher.personId,
  publisherController: publisher.controllerId,
  claimantId: claimant.personId,
  claimantController: claimant.controllerId,
  status: 'claimed',
}

describe('quest permissions', () => {
  it('lets only the publisher edit a pre-claim quest', () => {
    const open: QuestFacts = { ...claimedQuest, claimantId: undefined, claimantController: undefined, status: 'open' }
    expect(canEditQuest(open, publisher)).toBe(true)
    expect(canEditQuest(open, claimant)).toBe(false)
    expect(canEditQuest(claimedQuest, publisher)).toBe(false)
  })

  it('lets only the claimant deliver and refuses after settlement', () => {
    expect(canDeliver(claimedQuest, claimant)).toBe(true)
    expect(canDeliver(claimedQuest, publisher)).toBe(false)
    expect(canDeliver({ ...claimedQuest, status: 'settled' }, claimant)).toBe(false)
  })

  it('lets the publisher cancel anything not final', () => {
    expect(canCancelQuest(claimedQuest, publisher)).toBe(true)
    expect(canCancelQuest({ ...claimedQuest, status: 'settled' }, publisher)).toBe(false)
    expect(canCancelQuest(claimedQuest, claimant)).toBe(false)
  })
})

describe('review conflicts', () => {
  it('refuses the publisher, the claimant and a controller sibling', () => {
    expect(isConflictedReviewer(claimedQuest, publisher)).toBe(true)
    expect(isConflictedReviewer(claimedQuest, claimant)).toBe(true)
    expect(isConflictedReviewer(claimedQuest, sibling)).toBe(true)
  })

  it('accepts an unrelated reviewer', () => {
    expect(isConflictedReviewer(claimedQuest, outsider)).toBe(false)
    expect(sameController(publisher, sibling)).toBe(true)
    expect(sameController(publisher, outsider)).toBe(false)
  })
})

describe('licenses and allowances', () => {
  it('uses permanent, counted and timed licenses differently', () => {
    expect(licenseUsable({ status: 'active', mode: 'permanent' }, 100)).toBe(true)
    expect(licenseUsable({ status: 'active', mode: 'uses', remainingUses: 0 }, 100)).toBe(false)
    expect(licenseUsable({ status: 'active', mode: 'uses', remainingUses: 2 }, 100)).toBe(true)
    expect(licenseUsable({ status: 'active', mode: 'duration', expiresAt: 50 }, 100)).toBe(false)
    expect(licenseUsable({ status: 'revoked', mode: 'permanent' }, 100)).toBe(false)
  })

  it('refuses a skill whose tool dependency is missing', () => {
    const license: LicenseFacts = { status: 'active', mode: 'permanent' }
    expect(canMountSkill(license, true, 100)).toBe(true)
    expect(canMountSkill(license, false, 100)).toBe(false)
  })

  it('denies above the limit and asks the user above the approval threshold', () => {
    const allowance = { vcLimit: 500, requiresApprovalAbove: 100 }
    expect(allowanceDecision(allowance, 50)).toBe('allow')
    expect(allowanceDecision(allowance, 101)).toBe('approve')
    expect(allowanceDecision(allowance, 501)).toBe('deny')
  })
})
