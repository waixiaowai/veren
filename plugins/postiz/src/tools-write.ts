/**
 * 写工具矩阵：submit_post / reschedule_post / delete_post。
 * 写语义一步到位：复核 → 整组落库 → 作业登记；失败分类结构化上抛。
 * The write tool matrix: submit_post / reschedule_post / delete_post. A
 * whole write step at once: review → whole-group landing → job registration;
 * failures surface as structured values.
 * @module @veren/postiz/tools-write
 */
import { defineTool } from '@deepseek-ai/dsh-tools'
import { DomainError } from './domain/errors.ts'
import type { ScheduleRequest, SubmitInput } from './domain/inputs.ts'
import { OUTPUT_SCHEMA, canonicalRecord, dataValue, renderValue, toErrorValue } from './tools-shared.ts'

/** 单组织部署的固定组织 id（多组织支持延后接线）/
 * the fixed organization id of the single-tenant deployment (multi-org support wires later) */
const DEFAULT_ORG = 'main'

/** 提交工具绑定 / the submit tool bindings */
export interface WriteToolBindings {
  /** 提交（authoring 绑定）/ the submission (authoring's binding) */
  readonly submit: (input: SubmitInput) => Promise<{ group: string; rootPostIds: readonly string[]; state: string; workflowStarted: boolean; publishAtUtc: string }>
  /** 排期（scheduling 绑定）/ the schedule (scheduling's binding) */
  readonly schedule: (request: ScheduleRequest) => Promise<ScheduleResultLike>
  /** 软删整组 + 撤销作业 / soft-deletes a group and cancels its jobs */
  readonly deletePost: (organizationId: string, rootPostId: string) => Promise<void>
  /** 判别渠道的 provider（设置判别字段自动填写）/ resolves the channel's provider (the settings discriminator auto-filled) */
  readonly providerOf: (integrationId: string, organizationId: string) => string | undefined
}

/** 排期结果的执行时形状 / the schedule result's runtime shape */
export interface ScheduleResultLike {
  readonly publishAtUtc: string
  readonly state: string
  readonly workflowId: string
  readonly workflowStarted: boolean
}

/** 装配写工具（本地名）/ assembles the write tools (local names) */
export function createPostizWriteTools(bindings: WriteToolBindings): Array<ReturnType<typeof defineTool>> {
  return [submitPostTool(bindings), reschedulePostTool(bindings), deletePostTool(bindings)]
}

/** submit_post / submit_post */
function submitPostTool(bindings: WriteToolBindings) {
  return defineTool({
    name: 'submit_post',
    description: 'Submit one content group: every selected channel gets its own root record. intent=draft stores a draft (nonempty content required), intent=schedule validates the settings/limits/media stack then queues and registers the job, intent=now publishes immediately, intent=update plans in-place content/settings changes without touching the state or job. republish=true is REQUIRED to requeue a published post. intervalInDays sets a repeat chain. group=<existingId> performs the idempotent in-place update (no new rows). An invalid submission fails with the per-channel rejection list; nothing lands.',
    parameters: {
      content: { type: 'string', required: true, description: '正文文本（推送至每个渠道同一份；链式后续稍后支持逐渠道改写）' },
      integrationIds: { type: 'array', items: { type: 'string' }, required: true, description: '已连接且可用的渠道 id 列表（list_channels）' },
      intent: { type: 'string', required: true, description: 'draft|schedule|now|update' },
      publishAt: { type: 'string', description: 'UTC 时刻，如 2026-01-01T09:30:00Z（schedule 必填）' },
      republish: { type: 'boolean', description: '显式重发意图' },
      intervalInDays: { type: 'number', description: '重复间隔（天）' },
      group: { type: 'string', description: '既有内容组标识（就地更新路径）' },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async (args: unknown) => {
      try {
        return dataValue(canonicalRecord(await bindings.submit(submitInputOf(bindings, args))))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/** submit 工具的入参 / the submit tool's input */
interface SubmitToolArgs {
  readonly content: string
  readonly integrationIds: readonly string[]
  readonly intent: SubmitInput['intent']
  readonly publishAt?: string
  readonly republish?: boolean
  readonly intervalInDays?: number
  readonly group?: string
}

/** 工具入参 → 领域提交输入（每渠道一份 settings，判别字段取渠道的 provider）/
 * the tool args → the domain submission (one settings per channel; the discriminator takes the channel's provider) */
function submitInputOf(bindings: WriteToolBindings, args: unknown): SubmitInput {
  const input = args as SubmitToolArgs
  return {
    organizationId: DEFAULT_ORG,
    intent: input.intent,
    publishAt: input.publishAt ?? new Date().toISOString(),
    group: input.group,
    shortLinks: false,
    republish: input.republish,
    intervalInDays: input.intervalInDays,
    creationMethod: 'MCP',
    channels: input.integrationIds.map((integrationId) => ({
      integrationId,
      settings: { __type: bindings.providerOf(integrationId, DEFAULT_ORG) ?? 'mock' },
      items: [{ content: input.content, delayMinutes: 0, media: [] }],
    })),
  }
}

/** reschedule_post / reschedule_post */
function reschedulePostTool(bindings: WriteToolBindings) {
  return defineTool({
    name: 'reschedule_post',
    description: 'Reschedule one root: action=schedule requeues it (republish=true REQUIRED for published posts; ERROR roots requeue for free) and rebuilds the same job; the default action=update only moves the moment (state and job untouched). 提前改期不会产生第二条内容。',
    parameters: {
      rootPostId: { type: 'string', required: true },
      publishAt: { type: 'string', required: true, description: 'UTC 时刻，如 2026-01-01T09:30:00Z' },
      action: { type: 'string', description: 'schedule|update（缺省 update）' },
      republish: { type: 'boolean', description: '显式重发意图' },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async (args: unknown) => {
      try {
        const input = args as { readonly rootPostId: string; readonly publishAt: string; readonly action?: string; readonly republish?: boolean }
        const result = await bindings.schedule({
          organizationId: DEFAULT_ORG,
          rootPostId: input.rootPostId,
          publishAt: input.publishAt,
          action: input.action === 'schedule' ? 'schedule' : 'update',
          republish: input.republish,
        })
        return dataValue(canonicalRecord(result))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/** delete_post / delete_post */
function deletePostTool(bindings: WriteToolBindings) {
  return defineTool({
    name: 'delete_post',
    description: 'Soft-delete one content group (history retained) and cancel its jobs. 软删不撤销已发布内容：平台侧原帖保留，本库仅摘除可见态。',
    parameters: { rootPostId: { type: 'string', required: true } },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async (args: unknown) => {
      try {
        const input = args as { readonly rootPostId: string }
        await bindings.deletePost(DEFAULT_ORG, input.rootPostId)
        return dataValue({ deleted: true, rootPostId: input.rootPostId })
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/* domain error re-export for the page layer's error surface / 为页面层保留的结构化错误面 */
export { DomainError }
export type { ScheduleRequest, SubmitInput }
