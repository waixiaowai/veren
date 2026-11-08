/**
 * B1 contract: the legacy equipment/material/crafting write routes are gone from the route
 * table, so their URLs cannot resolve; the plugin-economy routes and the surviving read routes
 * are still present. This pins the deletion so a later edit cannot quietly resurrect a write
 * path that the migration window does not expect.
 *
 * B1 契约：装备/材料/制作的旧写路由已从路由表移除，因此它们的 URL 无法解析；插件经济路由与幸存读路由仍在。
 * 本测试钉住这次删除，防止后续编辑悄悄复活迁移窗口不期待的写路径。
 *
 * @module @veren/game-character/tests/legacy-routes-removed
 */

import { describe, expect, it } from 'vitest'
import { ROUTES } from '../src/routes.ts'

/** The legacy route table that B1 removed. B1 移除的旧路由表。 */
const LEGACY: readonly string[] = [
  'GET /characters/:id/owned-equipment',
  'POST /characters/:id/buy',
  'POST /characters/:id/buy-equipment',
  'POST /characters/:id/skills',
  'POST /characters/:id/craft',
  'POST /characters/:id/equip',
  'POST /characters/:id/unequip',
  'POST /characters/:id/maintain',
  'GET /market/policy',
  'GET /market/listings',
  'POST /market/listings',
  'POST /market/listings/:listingId/buy',
  'POST /market/listings/:listingId/cancel',
  'POST /studios/:id/stock',
]

/** The plugin-economy write routes that must survive. 必须保留的插件经济写路由。 */
const PLUGIN_WRITES: readonly string[] = [
  'POST /plugins/refresh',
  'POST /plugins/:name/claims',
  'POST /plugins/:name/claims/verify',
  'POST /plugins/:name/versions',
  'POST /plugins/:name/publish',
  'POST /plugins/:name/delist',
  'POST /plugins/:name/upgrade',
  'POST /plugins/:name/trials',
  'POST /orders',
  'POST /feedback',
  'POST /testcases',
]

/** Route keys of the live table, as `METHOD pattern`. 运行中路由表的键，形如 `METHOD pattern`。 */
const live = new Set(ROUTES.map(route => `${route.method} ${route.pattern}`))

/** Whether one live pattern matches one concrete path. 某条运行中模式是否匹配一个具体路径。 */
function matches(pattern: string, path: string): boolean {
  const left = pattern.split('/').filter(segment => segment !== '')
  const right = path.split('/').filter(segment => segment !== '')
  if (left.length !== right.length) return false
  return left.every((segment, index) => segment.startsWith(':') || segment === right[index])
}

describe('legacy write routes removed', () => {
  it('keeps no legacy equipment, material, crafting, market or studio-stock write route', () => {
    for (const legacy of LEGACY) expect(live.has(legacy), legacy).toBe(false)
  })

  it('cannot resolve the old URLs any more', () => {
    const oldPaths = [
      ['GET', '/characters/person-a/owned-equipment'], ['POST', '/characters/person-a/buy'],
      ['POST', '/characters/person-a/buy-equipment'], ['POST', '/characters/person-a/skills'],
      ['POST', '/characters/person-a/craft'], ['POST', '/characters/person-a/equip'],
      ['POST', '/characters/person-a/unequip'], ['POST', '/characters/person-a/maintain'],
      ['GET', '/market/listings'], ['POST', '/market/listings'],
      ['POST', '/market/listings/listing-1/buy'], ['POST', '/market/listings/listing-1/cancel'],
      ['POST', '/studios/studio-1/stock'],
    ] as const
    for (const [method, path] of oldPaths) {
      const resolved = ROUTES.some(route => route.method === method && matches(route.pattern, path))
      expect(resolved, `${method} ${path}`).toBe(false)
    }
  })

  it('keeps every plugin-economy write route and the surviving read routes', () => {
    for (const plugin of PLUGIN_WRITES) expect(live.has(plugin), plugin).toBe(true)
    for (const read of ['GET /plugins', 'GET /licenses', 'GET /orders', 'GET /author/workbench',
      'POST /characters/:id/rest', 'POST /quests/:questId/take', 'GET /characters/:id/plan', 'GET /studios/:id/stock']) {
      expect(live.has(read), read).toBe(true)
    }
  })
})
