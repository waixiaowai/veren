/**
 * Market, rights, wallet and patron HTTP handlers.
 *
 * Buying is three calls on purpose — search, quote, then buy — because the design
 * keeps a stale price from being paid silently. The wallet route refuses to read
 * anybody else's budget: ownership is checked before the service is asked.
 *
 * 市场、权利、钱包与用户 HTTP 处理器。
 *
 * 购买刻意是三个调用——搜索、报价、再购买——因为设计不允许静默支付过期价格。钱包路由拒绝读取
 * 他人的预算：在询问服务之前先检查归属。
 *
 * @module @veren/economy/http-handlers-market
 */

import type { BudgetPeriod } from '@veren/economy-domain'
import type { EconomyService } from './service.ts'
import type { ActorDirectory } from './http-actors.ts'
import { partyOf } from './http-actors.ts'
import type { ApiRequest, ApiResponse } from './http-router.ts'
import {
  fail, fieldOf, listFieldOf, numberFieldOf, numberQueryOf, ok, queryOf, recordOf,
} from './http-helpers.ts'

/** Search the market. 搜索市场。 */
export async function listMarket(service: EconomyService, request: ApiRequest): Promise<ApiResponse> {
  try {
    return ok(await service.market.search({
      kind: queryOf(request.query, 'kind') as never, text: queryOf(request.query, 'text'),
    }))
  } catch (error: unknown) {
    return fail(error)
  }
}

/** Quote one listing for the caller's controller. 为调用方的控制主体报价。 */
export async function quote(service: EconomyService, actors: ActorDirectory, request: ApiRequest, listingId: string): Promise<ApiResponse> {
  try {
    const caller = actors.require(request.headers)
    return ok(await service.market.quote({ listingId, buyerController: caller.controllerId }))
  } catch (error: unknown) {
    return fail(error)
  }
}

/** Buy one quoted listing. 购买一份报价。 */
export async function buy(service: EconomyService, actors: ActorDirectory, request: ApiRequest): Promise<ApiResponse> {
  try {
    const caller = actors.require(request.headers)
    return ok(await service.market.buy({
      quote: recordOf(request.body)['quote'] as never, buyer: partyOf(caller),
      idempotencyKey: fieldOf(request.body, 'idempotencyKey'),
    }))
  } catch (error: unknown) {
    return fail(error)
  }
}

/** List one person's licenses; only their own. 列某个人的授权；只能是自己的。 */
export async function inventory(service: EconomyService, actors: ActorDirectory, request: ApiRequest): Promise<ApiResponse> {
  try {
    const personId = queryOf(request.query, 'personId') ?? actors.require(request.headers).personId
    actors.requireSelf(request.headers, personId)
    return ok(await service.rights.list({ ownerId: personId }))
  } catch (error: unknown) {
    return fail(error)
  }
}

/** Assemble the caller's requested versions. 装配调用方请求的版本。 */
export async function mount(service: EconomyService, actors: ActorDirectory, request: ApiRequest): Promise<ApiResponse> {
  try {
    const caller = actors.require(request.headers)
    return ok(await service.mounts.assemble({
      personId: caller.personId, sessionId: fieldOf(request.body, 'sessionId'),
      toolVersionIds: listFieldOf(request.body, 'toolVersionIds'),
      skillVersionIds: listFieldOf(request.body, 'skillVersionIds'),
    }))
  } catch (error: unknown) {
    return fail(error)
  }
}

/** Read one person's wallet and budget; only their own. 读某个人的钱包与预算；只能是自己的。 */
export async function identities(service: EconomyService): Promise<ApiResponse> {
  try {
    return ok(await service.ledger.directory())
  } catch (error: unknown) {
    return fail(error)
  }
}

export async function wallet(service: EconomyService, actors: ActorDirectory, request: ApiRequest): Promise<ApiResponse> {
  try {
    const caller = actors.require(request.headers)
    const personId = queryOf(request.query, 'personId') ?? caller.personId
    actors.requireSelf(request.headers, personId)
    const since = numberQueryOf(request.query, 'since') ?? 0
    return ok(await service.patron.budget({ personId, controllerId: caller.controllerId, since }))
  } catch (error: unknown) {
    return fail(error)
  }
}

/** Create or replace the caller's budget for one person. 创建或替换调用方给某个人的预算。 */
export async function setAllowance(service: EconomyService, actors: ActorDirectory, request: ApiRequest): Promise<ApiResponse> {
  try {
    const caller = actors.require(request.headers)
    return ok(await service.patron.setAllowance({
      userId: caller.personId, userControllerId: caller.controllerId,
      personId: fieldOf(request.body, 'personId'),
      personControllerId: fieldOf(request.body, 'personControllerId'),
      vcLimit: numberFieldOf(request.body, 'vcLimit'),
      modelTokenLimit: numberFieldOf(request.body, 'modelTokenLimit'),
      requiresApprovalAbove: numberFieldOf(request.body, 'requiresApprovalAbove'),
      period: (fieldOf(request.body, 'period') || 'day') as BudgetPeriod,
      expiresAt: numberFieldOf(request.body, 'expiresAt') || undefined,
    }))
  } catch (error: unknown) {
    return fail(error)
  }
}

/** Decide one pending approval as the granting user. 授权用户决定一条待批准。 */
export async function decideAllowance(service: EconomyService, actors: ActorDirectory, request: ApiRequest): Promise<ApiResponse> {
  try {
    const caller = actors.require(request.headers)
    return ok(await service.patron.approve({
      userId: caller.personId, actionKey: fieldOf(request.body, 'actionKey'),
      approved: recordOf(request.body)['approved'] !== false,
    }))
  } catch (error: unknown) {
    return fail(error)
  }
}

/** Fund one person from the caller's account. 从调用方账户给某个人拨款。 */
export async function fund(service: EconomyService, actors: ActorDirectory, request: ApiRequest): Promise<ApiResponse> {
  try {
    const caller = actors.require(request.headers)
    return ok(await service.patron.fund({
      userId: caller.personId, userControllerId: caller.controllerId,
      personId: fieldOf(request.body, 'personId'),
      personControllerId: fieldOf(request.body, 'personControllerId'),
      amount: numberFieldOf(request.body, 'amount'),
      idempotencyKey: fieldOf(request.body, 'idempotencyKey'),
    }))
  } catch (error: unknown) {
    return fail(error)
  }
}
