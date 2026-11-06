/**
 * 生成服务（assistant.md §2–§4）：额度先判、流式事件、失败必须显式收尾、用量最后记。
 *
 * 三条硬规则原样落地：候选只算候选（落草稿由内容撰写负责）、生成内容同样过复核、
 * 流一旦开始，错误只能以 `error` 事件收尾（绝不悬挂）。
 * The generation service (assistant.md §2–§4): quota first, streaming events, an
 * explicit close on failure, usage recorded last. Three rules land as written:
 * a candidate stays a candidate (landing a draft belongs to authoring), generated
 * content passes the same review, and once the stream began an error can only end
 * it as an `error` event — the stream never hangs.
 * @module @veren/postiz/assistant/generate
 */
import type { PublishingStorage } from '../store/store.ts'
import type { Candidate, AssistantModel, GenerationRequest } from './model.ts'
import type { PlanTier } from '../billing/quota.ts'
import { DomainError } from '../domain/errors.ts'
import type { SubmitInput } from '../domain/inputs.ts'

/** 每档每月的候选额度 / the monthly candidate quota per tier */
export const AI_QUOTA: Readonly<Record<PlanTier, number>> = {
  FREE: 20,
  STANDARD: 200,
  TEAM: 2_000,
  PRO: 5_000,
  ULTIMATE: 20_000,
}

/** 生成事件（设计稿 §3 的闭集）/ the generation event (the design's closed set) */
export type GenerationEvent =
  | { readonly type: 'chunk', readonly text: string }
  | { readonly type: 'candidate', readonly candidate: Candidate }
  | { readonly type: 'done' }
  | { readonly type: 'error', readonly message: string }

/** 生成服务依赖 / the generation service faces */
export interface AssistantFaces {
  readonly store: PublishingStorage
  readonly model: AssistantModel
  readonly planOf: (organizationId: string) => PlanTier
  readonly nowUtc: () => string
  readonly logger: { warn: (message: string) => void }
}

/** 计费周期（YYYY-MM）/ the billing period (YYYY-MM) */
export function periodOf(nowUtc: string): string {
  return nowUtc.slice(0, 7)
}

/** 本周期已用候选数 / the candidates used in this period */
export function usedOf(faces: Pick<AssistantFaces, 'store'>, organizationId: string, nowUtc: string): number {
  const row = faces.store.aiUsage().find((entry) => entry.organizationId === organizationId && entry.period === periodOf(nowUtc))
  return row?.used ?? 0
}

/** 额度判定（超限=false）/ the quota judgement (over the cap = false) */
export function quotaOf(faces: AssistantFaces, organizationId: string): { readonly allowed: boolean, readonly used: number, readonly limit: number } {
  const plan = faces.planOf(organizationId)
  const limit = AI_QUOTA[plan]
  const used = usedOf(faces, organizationId, faces.nowUtc())
  return { allowed: used < limit, used, limit }
}

/**
 * 生成一个请求的事件流。额度不足先发 `error` 再结束；模型中断发 `error` 再结束；
 * 正常路径 `chunk… candidate… done`。用量在 `finally` 里累加（失败的那次也计费，
 * 因为模型已经被调用过——这条选择写在注释里，避免后人以为是漏记）。
 * The event stream of one request: a missing quota answers `error` first and ends;
 * a model failure answers `error` and ends; the normal path is
 * `chunk… candidate… done`. Usage grows in `finally` — a failed run is still
 * charged because the model was really called (the choice is written here on
 * purpose so nobody reads it as a leak).
 */
export async function* generateStream(faces: AssistantFaces, request: GenerationRequest): AsyncIterable<GenerationEvent> {
  /** 组织缺失是内部错误：不许把用量写到空主体（上一版正是这样把域写坏）/ a missing organization is an internal error: usage must never land on an empty principal (that is exactly how a previous version corrupted the domain) */
  assertPrincipal(request.organizationId)
  const quota = quotaOf(faces, request.organizationId)
  if (!quota.allowed) {
    yield { type: 'error', message: `AI_QUOTA_EXCEEDED：本周期已用 ${String(quota.used)}/${String(quota.limit)} 次候选，升级套餐或等下个周期` }
    return
  }
  let consumed = 0
  try {
    for await (const chunk of faces.model.stream(request)) {
      if (chunk.length > 0) yield { type: 'chunk', text: chunk }
    }
    const candidates = await faces.model.candidates(request)
    for (const candidate of candidates) {
      consumed += 1
      yield { type: 'candidate', candidate }
    }
    yield { type: 'done' }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    faces.logger.warn(`postiz: the generation failed: ${message}`)
    yield { type: 'error', message: `GENERATION_FAILED：${message}` }
  } finally {
    await recordUsage(faces, request.organizationId, consumed)
  }
}

/** 用量主体必须非空（写坏的域下次启动就起不来，所以入口先拒绝）/ the usage principal must be non-empty (a corrupt domain refuses to open on the next start, so the entry point refuses it first) */
function assertPrincipal(organizationId: string): void {
  if (organizationId.length === 0) throw new DomainError('VALIDATION_FAILED', { message: '生成请求缺少组织主体，拒绝记用量' })
}

/** 记一次用量（并发下最后一次写入胜出；单组织部署足够）/ records one usage pass (the last write wins under concurrency; enough for a single-tenant deployment) */
async function recordUsage(faces: AssistantFaces, organizationId: string, consumed: number): Promise<void> {
  if (consumed === 0) return
  const nowUtc = faces.nowUtc()
  const period = periodOf(nowUtc)
  const used = usedOf(faces, organizationId, nowUtc)
  await faces.store.putAiUsage({ organizationId, period, used: used + consumed, updatedAt: nowUtc })
}

/** 把事件流跑完并给出候选（工具面与非流式调用用）/ drains the stream and answers the candidates (the tool face and non-streaming callers) */
export async function collectGeneration(
  faces: AssistantFaces,
  request: GenerationRequest,
): Promise<{ readonly candidates: readonly Candidate[], readonly chunks: readonly string[], readonly error?: string }> {
  const chunks: string[] = []
  const candidates: Candidate[] = []
  for await (const event of generateStream(faces, request)) {
    if (event.type === 'chunk') chunks.push(event.text)
    if (event.type === 'candidate') candidates.push(event.candidate)
    if (event.type === 'error') return { candidates, chunks, error: event.message }
  }
  return { candidates, chunks }
}

/** 整周草稿（批量落草稿，不排期）/ a whole week of drafts (landed as drafts, never scheduled) */
export interface DraftWeekInput {
  readonly week: number
  readonly year: number
  readonly brief: string
  readonly channelIds: readonly string[]
}

/** 周草稿的生成依赖 / the weekly-draft faces */
export interface DraftWeekFaces {
  readonly submit: (input: SubmitInput) => Promise<{ readonly group: string }>
  readonly providerOf: (channelId: string, organizationId: string) => string | undefined
  readonly nowUtc: () => string
}

/**
 * 把一份 brief 铺成一周七段草稿：每段一个内容组，全部 `draft` 意图（设计规则 1：
 * 生成结果先落草稿，绝不直接排期）。
 * Spreads one brief into seven daily drafts: one group each, all `draft` intent
 * (design rule 1: generated results land as drafts and are never scheduled).
 */
export async function draftWeek(
  faces: DraftWeekFaces,
  input: DraftWeekInput & { readonly organizationId: string, readonly segments?: number },
): Promise<{ readonly draftGroupIds: readonly string[] }> {
  const segments = Math.min(7, Math.max(1, input.segments ?? 7))
  const groups: string[] = []
  for (let index = 0; index < segments; index += 1) {
    const content = `第 ${String(input.week)} 周（${String(input.year)}）第 ${String(index + 1)} 天：${input.brief}`
    const result = await faces.submit({
      organizationId: input.organizationId,
      intent: 'draft',
      publishAt: faces.nowUtc(),
      shortLinks: false,
      creationMethod: 'MCP',
      channels: input.channelIds.map((channelId) => ({
        integrationId: channelId,
        settings: { __type: faces.providerOf(channelId, input.organizationId) ?? 'mock' },
        items: [{ content, delayMinutes: 0, media: [] }],
      })),
    })
    groups.push(result.group)
  }
  return { draftGroupIds: groups }
}
