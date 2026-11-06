/**
 * 测试装备：内存存储 + mock 渠道注册表 + 可注入时钟的 faces 组装。
 * The test rig: the in-memory store, the mock channel registry, and a faces
 * assembly with an injectable clock.
 * @module @veren/postiz/tests/helpers/rig
 */
import type { Context } from '@deepseek-ai/cordis'
import { ChannelRegistry } from '../../src/channel/registry.ts'
import { PublishingStorage } from '../../src/store/store.ts'
import type { IntegrationRow } from '../../src/store/rows.ts'
import type { SubmitFaces } from '../../src/authoring/submit.ts'
import type { SchedulerFaces } from '../../src/scheduling/scheduler.ts'
import type { WorkflowRegistry } from '../../src/domain/inputs.ts'
import { fakeDomainStore } from './fake-storage.ts'

/** 装备的可观测登记面 / the rig's observable registration face */
export interface JobLedger {
  /** 已登记的作业（内容根 id → 时刻）/ registered jobs (root id → moment) */
  readonly started: Map<string, string>
  /** 已终止的作业 / terminated jobs */
  readonly terminated: string[]
}

/**
 * 造一个内存存储（伪装 ctx.storageDomain）。
 * Builds an in-memory store (a faked ctx.storageDomain).
 */
export async function storageOf(): Promise<PublishingStorage> {
  const tables = fakeDomainStore()
  const ctx = {
    storageDomain: { get: () => undefined, open: tables.open },
    logger: { info: () => undefined, warn: () => undefined },
  } as unknown as Context
  const storage = new PublishingStorage()
  await storage.open(ctx)
  return storage
}

/** 造作业登记面（记录调用，可注入失败）/ builds the job-registry face (records calls; a failure is injectable) */
export function jobLedgerOf(options: { failStart?: boolean } = {}): JobLedger & WorkflowRegistry {
  const started = new Map<string, string>()
  const terminated: string[] = []
  return {
    started,
    terminated,
    async start(rootPostId: string, publishAtUtc: string): Promise<boolean> {
      if (options.failStart === true) return false
      started.set(rootPostId, publishAtUtc)
      return true
    },
    async terminateByPostId(rootPostId: string): Promise<void> {
      terminated.push(rootPostId)
      started.delete(rootPostId)
    },
  }
}

/** 播种一条渠道行（默认 ACTIVE mock）/ seeds one integration row (an ACTIVE mock by default) */
export async function seedIntegration(
  storage: PublishingStorage,
  row: Partial<IntegrationRow> & { id: string },
): Promise<IntegrationRow> {
  const integration: IntegrationRow = {
    id: row.id,
    organizationId: row.organizationId ?? 'main',
    internalId: row.internalId ?? `acct-${row.id}`,
    providerIdentifier: row.providerIdentifier ?? 'mock',
    name: row.name ?? 'Mock Channel',
    token: row.token ?? 'tok',
    state: row.state ?? 'ACTIVE',
    postingTimes: row.postingTimes ?? [540, 600, 660],
    createdAt: row.createdAt ?? '2026-01-01T00:00:00.000Z',
    ...(row.deletedAt === undefined ? {} : { deletedAt: row.deletedAt }),
  }
  await storage.putIntegration(integration)
  return integration
}

/** 固定时钟（测试用）/ the fixed clock (for tests) */
export const FIXED_NOW = '2026-01-02T08:00:00.000Z'

/** 造 submit 的 faces / builds the submission faces */
export async function submitRigOf(options: { failStart?: boolean } = {}): Promise<{
  readonly storage: PublishingStorage
  readonly registry: ChannelRegistry
  readonly jobs: JobLedger & WorkflowRegistry
  readonly faces: SubmitFaces
}> {
  const storage = await storageOf()
  const registry = new ChannelRegistry()
  registry.registerBuiltins()
  const jobs = jobLedgerOf(options)
  const faces: SubmitFaces = {
    store: storage,
    registry,
    startWorkflows: async (rootPostIds: readonly string[], publishAtUtc: string) =>
      Promise.all(rootPostIds.map((rootPostId) => jobs.start(rootPostId, publishAtUtc))),
    nowUtc: () => FIXED_NOW,
  }
  await seedIntegration(storage, { id: 'int-a' })
  await seedIntegration(storage, { id: 'int-b' })
  return { storage, registry, jobs, faces }
}

/** 造 scheduler 的 faces / builds the scheduler faces */
export function schedulerFacesOf(storage: PublishingStorage, jobs: WorkflowRegistry): SchedulerFaces {
  return { store: storage, workflows: jobs, nowUtc: () => FIXED_NOW }
}
