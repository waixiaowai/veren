/**
 * 装配期运行时面（照 zhihu-ops 的 runtime.ts 判例）：facilitates 页面、工具、
 * 排期与作业体共享的依赖在后组装。本文件只组装，不执行业务。
 * The assembly-time runtime faces (the zhihu-ops precedent): the shared
 * dependencies of pages, tools, scheduling and the job body assemble here.
 * This file only assembles; it runs no business.
 * @module @veren/postiz/runtime
 */
import type { ChannelRegistry } from './channel/registry.ts'
import type { AuthGrant, ChannelCredential } from './domain/contract.ts'
import type { ScheduleRequest, ScheduleResult, SubmitInput, SubmitResult, WorkflowRegistry } from './domain/inputs.ts'
import type { IntegrationRow, PostRow } from './store/rows.ts'
import type { PublishingStorage } from './store/store.ts'
import type { SubmitFaces } from './authoring/submit.ts'
import { assertContentQuota } from './billing/quota.ts'
import { DomainError } from './domain/errors.ts'
import type { BillingMode } from './billing/quota.ts'
import type { SchedulerFaces } from './scheduling/scheduler.ts'
import type { ChannelAction } from './channel/governance.ts'

/** 提交/排期都面向的组织 id / the organization every submission and schedule routes to */
export const DEFAULT_ORG = 'main'

/** 渠道治理面（授权 + 生命周期 + 配额）/ the channel-governance faces (authorization + lifecycle + quota) */
export interface ChannelFaces {
  readonly beginAuthorization: (organizationId: string, providerIdentifier: string, instanceUrl?: string) => Promise<AuthGrant>
  readonly completeAuthorization: (organizationId: string, stateToken: string, code: string) => Promise<{ integration: IntegrationRow, updated: boolean }>
  readonly applyAction: (organizationId: string, channelId: string, action: ChannelAction) => Promise<IntegrationRow>
  readonly renew: () => Promise<string[]>
  readonly refreshForRetry: (row: IntegrationRow) => Promise<{ integration: IntegrationRow, retryable: boolean }>
  readonly quotaOf: (organizationId: string) => { plan: string, limit: number, used: number }
}

/** 装配出的全部面 / the assembled faces */
export interface PostizFaces {
  readonly storage: PublishingStorage
  readonly registry: ChannelRegistry
  readonly workflows: WorkflowRegistry & { enqueueOccurrence: (rootPostId: string, occurrence: number, waitMs: number) => Promise<void> }
  readonly submitFaces: SubmitFaces
  readonly schedulerFaces: SchedulerFaces
  /** 渠道治理面（授权/生命周期/续期/配额）/ the channel-governance faces */
  readonly channelFaces: ChannelFaces
  /** 就地提交绑定（submit 的闭包）/ the bound submission (submit's closure) */
  readonly submitBound: (input: SubmitInput) => Promise<SubmitResult>
  /** 排期绑定（schedule 的闭包）/ the bound schedule (schedule's closure) */
  readonly scheduleBound: (request: ScheduleRequest) => Promise<ScheduleResult>
  /** 软删整组绑定 / the soft-clean closure */
  readonly deleteBound: (organizationId: string, rootPostId: string) => Promise<void>
  /** provider 判别（工具的 settings 自动补 __type）/ the provider resolver (the tools' settings fill __type) */
  readonly providerOf: (integrationId: string, organizationId: string) => string | undefined
  /** 每渠道根的一条作业登记 / one job registration per channel root */
  readonly startWorkflows: (rootPostIds: readonly string[], publishAtUtc: string) => Promise<boolean[]>
  /** 页面首屏的行来源 / the page first-screens' row source */
  readonly postsLite: () => readonly PostRow[]
  /** 可注入时钟 / the injectable clock */
  readonly nowUtc: () => string
}

/**
 * 组装一个面集合（作业体的 requeue/泵由入口注入）。
 * Assembles the face set (the job body's requeue and pump inject at the entry).
 */
export function assembleFaces(args: AssembleArgs): PostizFaces {
  const { storage, registry, workflows } = args
  const nowUtc = (): string => new Date().toISOString()
  const startWorkflows = (rootPostIds: readonly string[], publishAtUtc: string): Promise<boolean[]> => startWorkflowsOf(args, rootPostIds, publishAtUtc)
  const submitFaces = {
    store: storage,
    registry,
    startWorkflows,
    nowUtc,
    /** 内容组月配额（P2）：自建模式不计数，配置模式按档位判定 / the monthly content-group quota (P2): self-hosted counts nothing; configured mode judges by tier */
    assertContentQuota: (organizationId: string) => assertContentQuotaOf(args, storage, organizationId, nowUtc),
  }
  const schedulerFaces = { store: storage, workflows, nowUtc }
  const channelFaces = assembleChannelFaces(args)
  return {
    storage, registry, workflows, submitFaces, schedulerFaces, channelFaces,
    submitBound: (input) => submit(submitFaces, input),
    scheduleBound: (request) => schedule(schedulerFaces, request),
    deleteBound: (organizationId, rootPostId) => deleteGroupOf(args, organizationId, rootPostId),
    providerOf: (integrationId, organizationId) => providerOf(storage, integrationId, organizationId),
    startWorkflows,
    postsLite: () => storage.posts(),
    nowUtc,
  }
}

/** 渠道治理面的组装（授权、生命周期、续期、配额）/
 * the channel-governance faces' assembly (authorization, lifecycle, renewal, quota) */
function assembleChannelFaces(args: AssembleArgs): ChannelFaces {
  const { storage, registry } = args
  const nowMs = (): number => Date.now()
  const faces = {
    store: storage,
    registry,
    assertQuota: (organizationId: string, reauthorizing: boolean) =>
      assertChannelQuota({ store: storage, planOf: () => DEFAULT_PLAN }, organizationId, reauthorizing),
    notifyReconnect: async (row: IntegrationRow, reason: string) => { await args.notifyReconnect?.(row, reason) },
    nowMs,
    nowUtc: () => new Date(nowMs()).toISOString(),
  }
  return {
    beginAuthorization: (organizationId, providerIdentifier, instanceUrl) => beginAuthorization(faces, {
      organizationId,
      providerIdentifier,
      ...(instanceUrl === undefined ? {} : { instanceUrl }),
    }),
    completeAuthorization: (organizationId, stateToken, code) => completeAuthorization(faces, { organizationId, stateToken, code }),
    applyAction: (organizationId, channelId, action) => applyChannelAction(faces, { organizationId, channelId, action }),
    renew: () => renewExpiring(faces),
    refreshForRetry: (row) => refreshForRetry(faces, row),
    quotaOf: (organizationId) => quotaSnapshot({ store: storage, planOf: () => DEFAULT_PLAN }, organizationId),
  }
}

/** 装配实参 / the assembly args */
export interface AssembleArgs {
  readonly storage: PublishingStorage
  readonly registry: ChannelRegistry
  readonly workflows: WorkflowRegistry & { enqueueOccurrence: (rootPostId: string, occurrence: number, waitMs: number) => Promise<void> }
  /** 需重连通知（入口绑定任务中心）/ the reconnect notice (the entry binds the task center) */
  readonly notifyReconnect?: (row: IntegrationRow, reason: string) => Promise<void>
  /** 套餐档位（缺省 STANDARD）/ the plan tier (STANDARD by default) */
  readonly plan?: PlanTier
  /** 计费模式（缺省 configured；selfhost=全部放行，P4）/ the billing mode (configured by default; selfhost allows everything, P4) */
  readonly billingMode?: BillingMode
}

/** 单组织部署的套餐档位（联网计费前的静态档位）/ the plan tier of a single-tenant deployment (static until billing wires in) */
const DEFAULT_PLAN: PlanTier = 'STANDARD'

/** 每渠道根各自登记一条作业 / registers one job per channel root */
async function startWorkflowsOf(args: AssembleArgs, rootPostIds: readonly string[], publishAtUtc: string): Promise<boolean[]> {
  const started: boolean[] = []
  for (const rootPostId of rootPostIds) {
    if (rootPostId.length === 0) { started.push(false); continue }
    started.push(await args.workflows.start(rootPostId, publishAtUtc))
  }
  return started
}

/* 提交/排期/渠道直接 import 自己的领域模块（无环：它们不依赖本文件）/
   The bindings import the domain modules directly (no cycle: none of them depends on this file). */
import { submit } from './authoring/submit.ts'
import { schedule } from './scheduling/scheduler.ts'
import { beginAuthorization, completeAuthorization } from './channel/authorization.ts'
import { applyChannelAction, refreshForRetry, renewExpiring } from './channel/governance.ts'
import { assertChannelQuota, quotaSnapshot, type PlanTier } from './billing/quota.ts'

/** 提交绑定 / the submission binding */
export async function submitBind(faces: PostizFaces, input: SubmitInput): Promise<SubmitResult> {
  return await submit(faces.submitFaces, input)
}

/** 排期绑定 / the schedule binding */
export async function scheduleBind(faces: PostizFaces, request: ScheduleRequest): Promise<ScheduleResult> {
  return await schedule(faces.schedulerFaces, request)
}

/** 软删整组：全部行（同一 group）软删 + 撤销两条作业形状 / soft-cleans the whole group: every row (same group) plus both job-key shapes */
export async function deleteGroupOf(args: AssembleArgs, organizationId: string, rootPostId: string): Promise<void> {
  const deletedAt = new Date().toISOString()
  const root = args.storage.posts().find((row) => row.id === rootPostId && row.organizationId === organizationId && row.deletedAt === undefined)
  if (root === undefined) throw new DomainError('POST_NOT_FOUND', { message: `内容 ${rootPostId} 不存在或不属于当前组织` })
  const group = args.storage.posts().filter((row) => row.groupId === root.groupId && row.deletedAt === undefined)
  for (const row of group) {
    await args.storage.putPost({ ...row, state: row.state, deletedAt })
  }
  await args.workflows.terminateByPostId(rootPostId)
}

/** provider 判别 / the provider resolver */
function providerOf(storage: PublishingStorage, integrationId: string, organizationId: string): string | undefined {
  return storage.integrations().find((row) => row.id === integrationId && row.organizationId === organizationId && row.deletedAt === undefined)?.providerIdentifier
}

/** 内容组月配额的绑定：自建模式放行（P4），配置模式按档位判定（P2）/
 * the content-quota binding: self-hosted allows everything (P4); configured mode
 * judges by tier (P2) */
function assertContentQuotaOf(
  args: AssembleArgs,
  storage: PublishingStorage,
  organizationId: string,
  nowUtc: () => string,
): void {
  if (args.billingMode !== 'configured') return
  assertContentQuota({
    store: storage,
    planOf: () => args.plan ?? 'STANDARD',
    nowUtc,
  }, organizationId)
}
