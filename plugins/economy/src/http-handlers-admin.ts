/**
 * Craft, policy, evolution and discussion HTTP handlers.
 *
 * These are the slower surfaces: production review, published parameters and
 * negotiation. They share one rule — the caller's identity comes from the seam,
 * never from the body — so a model that names an operator in JSON still is not
 * one.
 *
 * 生产、政策、进化与讨论 HTTP 处理器。
 *
 * 这些是较慢的面：生产审核、已发布参数与协商。它们共享一条规则——调用方身份来自接缝，绝不来自
 * 请求体——因此模型在 JSON 里自称运营者也仍然不是。
 *
 * @module @veren/economy/http-handlers-admin
 */

import { economyError, type Environment } from '@veren/economy-domain'
import type { EconomyService } from './service.ts'
import type { ActorDirectory } from './http-actors.ts'
import { partyOf } from './http-actors.ts'
import type { ApiRequest, ApiResponse } from './http-router.ts'
import { fail, fieldOf, listFieldOf, numberFieldOf, ok, queryOf, recordOf } from './http-helpers.ts'

/** List one author's production orders. 列某个作者的生产单。 */
export async function godView(service: EconomyService, request: ApiRequest): Promise<ApiResponse> {
  try {
    if (!service.economyConfig.operatorView) throw economyError('forbidden', 'the founder view is disabled', {})
    const operatorId = request.headers['x-economy-actor'] ?? 'operator_panel'
    return ok(await service.operator.godView({ operatorId }))
  } catch (error: unknown) {
    return fail(error)
  }
}

export async function listCraft(service: EconomyService, request: ApiRequest): Promise<ApiResponse> {
  try {
    return ok(await service.crafts.list({ authorId: queryOf(request.query, 'authorId') ?? '' }))
  } catch (error: unknown) {
    return fail(error)
  }
}

/** Create one production order as the caller. 以调用方身份创建生产单。 */
export async function createCraft(service: EconomyService, actors: ActorDirectory, request: ApiRequest): Promise<ApiResponse> {
  try {
    const caller = actors.require(request.headers)
    return ok(await service.crafts.create({
      author: partyOf(caller),
      kind: (fieldOf(request.body, 'kind') || 'tool') as never, title: fieldOf(request.body, 'title'),
      artifactRef: fieldOf(request.body, 'artifactRef'), dependencies: listFieldOf(request.body, 'dependencies'),
      testEvidence: listFieldOf(request.body, 'testEvidence'), price: numberFieldOf(request.body, 'price'),
      licenseMode: (fieldOf(request.body, 'licenseMode') || 'permanent') as never,
      licenseUses: numberFieldOf(request.body, 'licenseUses') || undefined,
      idempotencyKey: fieldOf(request.body, 'idempotencyKey'),
    }))
  } catch (error: unknown) {
    return fail(error)
  }
}

/** Fund one production order as its author. 以作者身份资助生产单。 */
export async function fundCraft(service: EconomyService, actors: ActorDirectory, request: ApiRequest, craftId: string): Promise<ApiResponse> {
  try {
    return ok(await service.crafts.fund({ craftId, actor: partyOf(actors.require(request.headers)) }))
  } catch (error: unknown) {
    return fail(error)
  }
}

/** Advance one production order as its author. 以作者身份推进生产单。 */
export async function advanceCraft(service: EconomyService, actors: ActorDirectory, request: ApiRequest, craftId: string): Promise<ApiResponse> {
  try {
    return ok(await service.crafts.advance({
      craftId, actor: partyOf(actors.require(request.headers)),
      to: (fieldOf(request.body, 'to') || 'testing') as never,
    }))
  } catch (error: unknown) {
    return fail(error)
  }
}

/** Review one production order as the caller. 以调用方身份审核生产单。 */
export async function reviewCraft(service: EconomyService, actors: ActorDirectory, request: ApiRequest, craftId: string): Promise<ApiResponse> {
  try {
    return ok(await service.crafts.review({
      craftId, reviewer: partyOf(actors.require(request.headers)),
      verdict: recordOf(request.body)['verdict'] === 'reject' ? 'reject' : 'approve',
      reason: fieldOf(request.body, 'reason') || undefined,
    }))
  } catch (error: unknown) {
    return fail(error)
  }
}

/** Read the published parameters and the aggregate health. 读已发布参数与聚合健康。 */
export async function policy(service: EconomyService): Promise<ApiResponse> {
  try {
    const [parameters, health] = await Promise.all([service.policy.parameters(), service.policy.health()])
    return ok({ parameters, health })
  } catch (error: unknown) {
    return fail(error)
  }
}

/** Publish a new parameter version as the caller. 以调用方身份发布新参数版本。 */
export async function setPolicy(service: EconomyService, actors: ActorDirectory, request: ApiRequest): Promise<ApiResponse> {
  try {
    const caller = actors.require(request.headers)
    return ok(await service.policy.setParameters({
      marketFeeBps: numberFieldOf(request.body, 'marketFeeBps'),
      craftReviewFee: numberFieldOf(request.body, 'craftReviewFee'),
      starterBudget: numberFieldOf(request.body, 'starterBudget'), updatedBy: caller.personId,
    }))
  } catch (error: unknown) {
    return fail(error)
  }
}

/**
 * Read one environment's reuse list and current baseline.
 * @param service - the service.
 * @param request - the request whose query carries the environment facts.
 * @returns the niche, baseline and ranked candidates.
 */
export async function evolution(service: EconomyService, request: ApiRequest): Promise<ApiResponse> {
  try {
    const environment = environmentOf(request)
    const niche = await service.evolution.registerNiche(environment)
    const [reuse, baseline] = await Promise.all([
      service.evolution.reuse(environment), service.evolution.baseline({ nicheKey: niche.niche_key }),
    ])
    return ok({ niche, baseline, reuse })
  } catch (error: unknown) {
    return fail(error)
  }
}

/** Propose one candidate as the caller. 以调用方身份提出候选。 */
export async function proposeCandidate(service: EconomyService, actors: ActorDirectory, request: ApiRequest): Promise<ApiResponse> {
  try {
    const caller = actors.require(request.headers)
    return ok(await service.evolution.propose({
      authorId: caller.personId, nicheKey: fieldOf(request.body, 'nicheKey'),
      capabilityKey: fieldOf(request.body, 'capabilityKey'),
      assetKind: (fieldOf(request.body, 'assetKind') || 'skill') as never,
      title: fieldOf(request.body, 'title'), artifactRef: fieldOf(request.body, 'artifactRef'),
      versionLabel: fieldOf(request.body, 'versionLabel') || '1',
      parentIds: listFieldOf(request.body, 'parentIds'), motive: fieldOf(request.body, 'motive'),
    }))
  } catch (error: unknown) {
    return fail(error)
  }
}

/** Record one proposal against an economic revision. 针对某个版本记录一条提议。 */
export async function discuss(service: EconomyService, actors: ActorDirectory, request: ApiRequest): Promise<ApiResponse> {
  try {
    const caller = actors.require(request.headers)
    return ok(await service.social.propose({
      actor: partyOf(caller),
      referenceKind: (fieldOf(request.body, 'referenceKind') || 'quest') as never,
      referenceId: fieldOf(request.body, 'referenceId'),
      revision: numberFieldOf(request.body, 'revision'),
      body: fieldOf(request.body, 'body'), amount: numberFieldOf(request.body, 'amount') || undefined,
    }))
  } catch (error: unknown) {
    return fail(error)
  }
}

/**
 * Read the environment facts one evolution query carries, comma-separated.
 * @param request - the request.
 * @returns the environment.
 */
function environmentOf(request: ApiRequest): Environment {
  const list = (name: string): readonly string[] =>
    (queryOf(request.query, name) ?? '').split(',').map(entry => entry.trim()).filter(entry => entry !== '')
  return {
    observedInputs: list('observedInputs'), environmentFacts: list('environmentFacts'),
    acceptanceRefs: list('acceptanceRefs'), budgetClass: queryOf(request.query, 'budgetClass') ?? 'small',
    evidenceVersion: queryOf(request.query, 'evidenceVersion') ?? 'v1',
  }
}
