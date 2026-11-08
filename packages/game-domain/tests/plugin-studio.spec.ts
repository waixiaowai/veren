/**
 * Studio shared-licence acceptance: only active grants of studios the person currently
 * belongs to count, the same offer version is deduplicated deterministically, and every
 * effective licence keeps its studio provenance so it never reads as a personal grant.
 *
 * 工作室共享授权验收：只有此人当前所属工作室的 active 授权才生效，同一商品版本按确定规则去重，每份生效
 * 授权都保留工作室来源，因此绝不会被当成个人授权。
 *
 * @module @veren/game-domain/tests/plugin-studio
 */

import { describe, expect, it } from 'vitest'
import { effectiveStudioGrants, type StudioLicenseGrant, type StudioMembership } from '../src/index.ts'

/** One studio grant row. 一行工作室授权。 */
function grant(
  id: string, studioId: string, version = '1.0.0', status: 'active' | 'revoked' = 'active',
): StudioLicenseGrant {
  return {
    id, studioId, offerName: '@acme/dsh-tool-deploy', version, sourceLicenseId: `lic_${id}`,
    grantedBy: 'person_1', status, createTime: 1_760_000_000_000, updateTime: 1_760_000_000_000,
  }
}

/** The person is a member of studio_a only. 此人仅是 studio_a 的成员。 */
const MEMBERSHIPS: readonly StudioMembership[] = [{ studioId: 'studio_a', personId: 'person_1' }]

/** Two active grants of studio_a, one of studio_b and one revoked grant. studio_a 两条 active、studio_b 一条、一条已撤销。 */
const GRANTS: readonly StudioLicenseGrant[] = [
  grant('grant_1', 'studio_a', '1.0.0'),
  grant('grant_2', 'studio_a', '2.0.0'),
  grant('grant_3', 'studio_b', '1.0.0'),
  grant('grant_4', 'studio_a', '3.0.0', 'revoked'),
]

describe('effective studio grants', () => {
  it('keeps only active grants of studios the person currently belongs to', () => {
    const effective = effectiveStudioGrants('person_1', MEMBERSHIPS, GRANTS)
    expect(effective.map(item => item.version)).toEqual(['1.0.0', '2.0.0'])
  })

  it('carries the provenance of every shared licence', () => {
    expect(effectiveStudioGrants('person_1', MEMBERSHIPS, GRANTS)[0]).toEqual({
      offerName: '@acme/dsh-tool-deploy', version: '1.0.0',
      sharedFrom: { studioId: 'studio_a', grantId: 'grant_1', sourceLicenseId: 'lic_grant_1' },
    })
  })

  it('deduplicates the same offer version shared by two studios, deterministically', () => {
    const both = [...MEMBERSHIPS, { studioId: 'studio_b', personId: 'person_1' }]
    const effective = effectiveStudioGrants('person_1', both, GRANTS)
    expect(effective.map(item => item.version)).toEqual(['1.0.0', '2.0.0'])
    expect(effective[0]?.sharedFrom.studioId).toBe('studio_a')
  })

  it('returns nothing when the person belongs to no studio', () => {
    expect(effectiveStudioGrants('person_2', MEMBERSHIPS, GRANTS)).toEqual([])
  })

  it('returns nothing when the studio has no active grant', () => {
    expect(effectiveStudioGrants('person_1', MEMBERSHIPS, [])).toEqual([])
  })
})
