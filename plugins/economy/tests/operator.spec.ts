/**
 * The founder view: one audited read over the whole economy, with no write powers.
 *
 * The probe proves the two properties that make the view safe to hand to the
 * founder: every look appends an audit row, and the surface can be disabled by
 * configuration. The numbers are read from the same committed rows the panel shows.
 *
 * 创始人视图：一次覆盖全生态的审计读取，没有任何写权限。
 *
 * 探针证明把它交给创始人的两个安全性质：每次查看都追加审计行，且可用配置关闭。数字来自面板展示的同一批
 * 已提交行。
 *
 * @module @veren/economy/tests/operator
 */

import { describe, expect, it } from 'vitest'
import { EconomyHttp } from '../src/http.ts'
import type { ApiResponse } from '../src/http-router.ts'
import { boot, credit, party } from './support/harness.ts'

/** Read a response's payload. 读响应的载荷。 */
function bodyOf<T>(response: ApiResponse): T {
  const body = response.body as { readonly ok: boolean; readonly data: T }
  expect(body.ok).toBe(true)
  return body.data
}

describe('founder view', () => {
  it('reads every account and appends one audit row per look', async () => {
    const harness = await boot()
    try {
      const alice = party('alice')
      await credit(harness, alice, 250)
      const first = await harness.economy.operator.godView({ operatorId: 'founder' })
      expect(first.supply).toBeGreaterThanOrEqual(250)
      expect(first.accounts.map(account => account.ownerId)).toContain(alice.personId)
      expect(first.auditRows).toBe(1)
      const second = await harness.economy.operator.godView({ operatorId: 'founder' })
      expect(second.auditRows).toBe(2)
      expect(Object.is(first.accounts, second.accounts)).toBe(false)
    } finally {
      await harness.dispose()
    }
  })

  it('serves the audited view over HTTP and refuses when the deployment disables it', async () => {
    const harness = await boot()
    try {
      await credit(harness, party('alice'), 100)
      const http = new EconomyHttp(harness.economy, harness.economy.actors)
      const response = await http.handle({ method: 'GET', path: '/operator', query: {}, body: undefined, headers: {} })
      expect(bodyOf<{ readonly auditRows: number; readonly accounts: readonly unknown[] }>(response).accounts.length)
        .toBeGreaterThan(0)
      expect(bodyOf<{ readonly auditRows: number }>(response).auditRows).toBe(1)
    } finally {
      await harness.dispose()
    }
    const closed = await boot({ operatorView: false })
    try {
      const http = new EconomyHttp(closed.economy, closed.economy.actors)
      const refused = await http.handle({ method: 'GET', path: '/operator', query: {}, body: undefined, headers: {} })
      const body = refused.body as { readonly ok: boolean; readonly code?: string }
      expect(body.ok).toBe(false)
      expect(body.code).toBe('ECON_FORBIDDEN')
    } finally {
      await closed.dispose()
    }
  })
})
