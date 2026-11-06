/**
 * Quest and settlement HTTP handlers.
 *
 * A handler resolves the caller, calls one service method and translates the
 * structured failure. No rule lives here: the service refuses what the design
 * refuses, and this layer only carries the answer.
 *
 * 任务与结算 HTTP 处理器。
 *
 * 处理器解析调用方、调用一个服务方法并翻译结构化失败。这里没有规则：服务拒绝设计所拒绝的，本层只搬运答案。
 *
 * @module @veren/economy/http-handlers-quests
 */

import type { QuestStatus } from '@veren/economy-domain'
import type { EconomyService } from './service.ts'
import type { ActorDirectory } from './http-actors.ts'
import { partyOf } from './http-actors.ts'
import type { ApiRequest, ApiResponse } from './http-router.ts'
import { fail, listFieldOf, numberFieldOf, numberQueryOf, ok, queryOf, recordOf } from './http-helpers.ts'
import { fieldOf } from './http-helpers.ts'

/** Read the caller's wallet, open work and licenses. 读调用方的钱包、在途工作与授权。 */
export async function overview(service: EconomyService, actors: ActorDirectory, request: ApiRequest): Promise<ApiResponse> {
  try {
    const caller = actors.require(request.headers)
    const since = numberQueryOf(request.query, 'since') ?? 0
    const [budget, quests, licenses] = await Promise.all([
      service.patron.budget({ personId: caller.personId, controllerId: caller.controllerId, since }),
      service.quests.list({ status: 'open' }),
      service.rights.list({ ownerId: caller.personId }),
    ])
    return ok({ budget, quests, licenses })
  } catch (error: unknown) {
    return fail(error)
  }
}

/** List quests by status. 按状态列任务。 */
export async function listQuests(service: EconomyService, request: ApiRequest): Promise<ApiResponse> {
  try {
    const status = (queryOf(request.query, 'status') ?? 'open') as QuestStatus
    return ok(await service.quests.list({ status, limit: numberQueryOf(request.query, 'limit') }))
  } catch (error: unknown) {
    return fail(error)
  }
}

/** Read one quest with its delivery and settlement. 读一条任务及其交付与结算。 */
export async function questDetail(service: EconomyService, questId: string): Promise<ApiResponse> {
  try {
    return ok({
      quest: await service.quests.read({ questId }),
      settlement: await service.quests.settlement({ questId }),
      delivery: await service.quests.deliveryOf({ questId }),
    })
  } catch (error: unknown) {
    return fail(error)
  }
}

/** Publish a quest as the caller. 以调用方身份发布任务。 */
export async function publishQuest(service: EconomyService, actors: ActorDirectory, request: ApiRequest): Promise<ApiResponse> {
  try {
    const caller = actors.require(request.headers)
    return ok(await service.quests.publish({
      publisher: partyOf(caller), title: fieldOf(request.body, 'title'), body: fieldOf(request.body, 'body'),
      requirements: listFieldOf(request.body, 'requirements'), acceptance: listFieldOf(request.body, 'acceptance'),
      requiredAssets: listFieldOf(request.body, 'requiredAssets'), reward: numberFieldOf(request.body, 'reward'),
      expiresAt: numberFieldOf(request.body, 'expiresAt') || undefined,
      idempotencyKey: fieldOf(request.body, 'idempotencyKey'),
    }))
  } catch (error: unknown) {
    return fail(error)
  }
}

/** Claim a quest as the caller. 以调用方身份接取任务。 */
export async function claimQuest(service: EconomyService, actors: ActorDirectory, request: ApiRequest, questId: string): Promise<ApiResponse> {
  try {
    return ok(await service.quests.claim({ questId, claimant: partyOf(actors.require(request.headers)) }))
  } catch (error: unknown) {
    return fail(error)
  }
}

/** Submit a delivery as the caller. 以调用方身份提交交付。 */
export async function deliverQuest(service: EconomyService, actors: ActorDirectory, request: ApiRequest, questId: string): Promise<ApiResponse> {
  try {
    return ok(await service.quests.submit({
      questId, actor: partyOf(actors.require(request.headers)), summary: fieldOf(request.body, 'summary'),
      artifacts: listFieldOf(request.body, 'artifacts'), evidence: listFieldOf(request.body, 'evidence'),
    }))
  } catch (error: unknown) {
    return fail(error)
  }
}

/** Decide one quest as the caller. 以调用方身份裁决任务。 */
export async function settleQuest(service: EconomyService, actors: ActorDirectory, request: ApiRequest, questId: string): Promise<ApiResponse> {
  try {
    return ok(await service.quests.settle({
      questId, actor: partyOf(actors.require(request.headers)),
      verdict: (recordOf(request.body)['verdict'] ?? 'approved') as never,
      reason: fieldOf(request.body, 'reason'), evidence: listFieldOf(request.body, 'evidence'),
    }))
  } catch (error: unknown) {
    return fail(error)
  }
}

/** Cancel one quest as its publisher. 以发布者身份取消任务。 */
export async function cancelQuest(service: EconomyService, actors: ActorDirectory, request: ApiRequest, questId: string): Promise<ApiResponse> {
  try {
    return ok(await service.quests.cancel({ questId, actor: partyOf(actors.require(request.headers)) }))
  } catch (error: unknown) {
    return fail(error)
  }
}
