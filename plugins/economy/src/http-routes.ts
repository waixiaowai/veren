/**
 * The economy's HTTP route table: one row per design operation.
 *
 * The table is the whole surface in one screen, so a route cannot exist without
 * the design naming it. Handlers live in the three handler modules by concern —
 * quests, market/rights/patron, production/policy/evolution — and stay short
 * because the work is the service call, not the parsing.
 *
 * 经济的 HTTP 路由表：每个设计操作一行。
 *
 * 这张表让整个面在一屏内可见，因此路由不可能在设计未点名时存在。处理器按关注点分住三个模块——
 * 任务、市场/权利/用户、生产/政策/进化——并且很短，因为工作是服务调用而不是解析。
 *
 * @module @veren/economy/http-routes
 */

import type { EconomyService } from './service.ts'
import type { ActorDirectory } from './http-actors.ts'
import type { RouteSpec } from './http-router.ts'
import {
  cancelQuest, claimQuest, deliverQuest, listQuests, overview, publishQuest, questDetail, settleQuest,
} from './http-handlers-quests.ts'
import {
  buy, decideAllowance, fund, identities, inventory, listMarket, mount, quote, setAllowance, wallet,
} from './http-handlers-market.ts'
import {
  advanceCraft, createCraft, discuss, evolution, fundCraft, godView, listCraft, policy, proposeCandidate,
  reviewCraft, setPolicy,
} from './http-handlers-admin.ts'

/**
 * Build every economy route.
 * @param service - the economy service.
 * @param actors - the caller seam.
 * @returns the route table.
 */
export function economyRoutes(service: EconomyService, actors: ActorDirectory): readonly RouteSpec[] {
  return [...questRoutes(service, actors), ...marketRoutes(service, actors), ...adminRoutes(service, actors)]
}

/**
 * The quest routes (the quest module's own operations).
 * 任务路由（任务模块自己的那些操作）。
 * @param service - the economy service.
 * @param actors - the caller seam.
 * @returns the quest route rows.
 */
function questRoutes(service: EconomyService, actors: ActorDirectory): readonly RouteSpec[] {
  return [
    { method: 'GET', pattern: '/overview', handle: async request => overview(service, actors, request) },
    { method: 'GET', pattern: '/quests', handle: async request => listQuests(service, request) },
    { method: 'GET', pattern: '/quests/:id', handle: async (_request, params) => questDetail(service, params['id'] as string) },
    { method: 'POST', pattern: '/quests', handle: async request => publishQuest(service, actors, request) },
    { method: 'POST', pattern: '/quests/:id/claim', handle: async (request, params) => claimQuest(service, actors, request, params['id'] as string) },
    { method: 'POST', pattern: '/quests/:id/deliver', handle: async (request, params) => deliverQuest(service, actors, request, params['id'] as string) },
    { method: 'POST', pattern: '/quests/:id/settle', handle: async (request, params) => settleQuest(service, actors, request, params['id'] as string) },
    { method: 'POST', pattern: '/quests/:id/cancel', handle: async (request, params) => cancelQuest(service, actors, request, params['id'] as string) },
  ]
}

/**
 * The market routes (orders, wallet, inventory and the allowances).
 * 市场路由（订单、钱包、库存与额度）。
 * @param service - the economy service.
 * @param actors - the caller seam.
 * @returns the market route rows.
 */
function marketRoutes(service: EconomyService, actors: ActorDirectory): readonly RouteSpec[] {
  return [
    { method: 'GET', pattern: '/market', handle: async request => listMarket(service, request) },
    { method: 'GET', pattern: '/market/:id/quote', handle: async (request, params) => quote(service, actors, request, params['id'] as string) },
    { method: 'POST', pattern: '/orders', handle: async request => buy(service, actors, request) },
    { method: 'GET', pattern: '/inventory', handle: async request => inventory(service, actors, request) },
    { method: 'POST', pattern: '/mounts', handle: async request => mount(service, actors, request) },
    { method: 'GET', pattern: '/identities', handle: async () => identities(service) },
    { method: 'GET', pattern: '/wallet', handle: async request => wallet(service, actors, request) },
    { method: 'POST', pattern: '/allowances', handle: async request => setAllowance(service, actors, request) },
    { method: 'POST', pattern: '/allowances/decide', handle: async request => decideAllowance(service, actors, request) },
    { method: 'POST', pattern: '/fund', handle: async request => fund(service, actors, request) },
  ]
}

/**
 * The production, policy and governance routes.
 * 生产、政策与治理路由。
 * @param service - the economy service.
 * @param actors - the caller seam.
 * @returns the production and governance route rows.
 */
function adminRoutes(service: EconomyService, actors: ActorDirectory): readonly RouteSpec[] {
  return [
    { method: 'GET', pattern: '/craft', handle: async request => listCraft(service, request) },
    { method: 'POST', pattern: '/crafts', handle: async request => createCraft(service, actors, request) },
    { method: 'POST', pattern: '/crafts/:id/fund', handle: async (request, params) => fundCraft(service, actors, request, params['id'] as string) },
    { method: 'POST', pattern: '/crafts/:id/advance', handle: async (request, params) => advanceCraft(service, actors, request, params['id'] as string) },
    { method: 'POST', pattern: '/crafts/:id/review', handle: async (request, params) => reviewCraft(service, actors, request, params['id'] as string) },
    { method: 'GET', pattern: '/operator', handle: async request => godView(service, request) },
    { method: 'GET', pattern: '/policy', handle: async () => policy(service) },
    { method: 'POST', pattern: '/policy', handle: async request => setPolicy(service, actors, request) },
    { method: 'GET', pattern: '/evolution', handle: async request => evolution(service, request) },
    { method: 'POST', pattern: '/evolution/candidates', handle: async request => proposeCandidate(service, actors, request) },
    { method: 'POST', pattern: '/discussions', handle: async request => discuss(service, actors, request) },
  ]
}
