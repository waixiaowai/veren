/**
 * 生成工具面（模型可调）：取候选与铺一周草稿。候选一律先落草稿、并且与手写内容同样过复核。
 * The generation tool face (model-callable): candidates and a week of drafts.
 * Candidates always land as drafts and pass the same review as hand-written text.
 * @module @veren/postiz/tools-assistant
 */
import { defineTool } from '@deepseek-ai/dsh-tools'
import type { Candidate } from './assistant/model.ts'
import { OUTPUT_SCHEMA, canonicalRecord, dataValue, renderValue, toErrorValue } from './tools-shared.ts'

/** 生成工具绑定 / the generation tool bindings */
export interface AssistantToolBindings {
  readonly organizationId: string
  readonly generate: (input: { topic: string, channelIdentifiers: readonly string[], tone?: 'neutral' | 'promotional' | 'technical', locale: string, variants: number }) => Promise<{ candidates: readonly Candidate[], chunks: readonly string[], error?: string }>
  readonly draftWeek: (input: { week: number, year: number, brief: string, channelIds: readonly string[] }) => Promise<{ draftGroupIds: readonly string[] }>
  readonly quota: () => { readonly allowed: boolean, readonly used: number, readonly limit: number }
}

/** 装配生成工具 / assembles the generation tools */
export function createPostizAssistantTools(bindings: AssistantToolBindings): Array<ReturnType<typeof defineTool>> {
  return [generateContentTool(bindings), draftWeekTool(bindings)]
}

/** generate_content：取候选（不落库、不排期）/ generate_content: reads candidates (no persistence, no scheduling) */
function generateContentTool(bindings: AssistantToolBindings) {
  return defineTool({
    name: 'generate_content',
    description: 'Generate several content candidates from a topic, tone, channels and target locale. 候选**不会自动落库或排期**：要用 submit_post 以 draft 意图落成草稿，且生成内容与手写内容走同一复核。额度不足会直接返回错误事件，不产生候选。',
    parameters: {
      topic: { type: 'string', required: true, description: '主题' },
      channelIdentifiers: { type: 'string', description: '目标渠道 id，逗号分隔（缺省用 mock）' },
      tone: { type: 'string', description: 'neutral / promotional / technical（缺省 neutral）' },
      locale: { type: 'string', description: '目标语言（缺省 zh-CN）' },
      variants: { type: 'number', description: '每渠道候选数（缺省 3）' },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 60_000,
    execute: async (args: unknown) => {
      try {
        const result = await bindings.generate(generationInputOf(args))
        const quota = bindings.quota()
        return dataValue(canonicalRecord({
          candidates: result.candidates.map((candidate) => canonicalRecord({ channelIdentifier: candidate.channelIdentifier, content: candidate.content })),
          chunks: result.chunks.length,
          quota: { used: quota.used, limit: quota.limit, allowed: quota.allowed },
          ...(result.error === undefined ? {} : { error: result.error }),
        }))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/** 工具入参 → 生成入参 / the tool args → the generation input */
function generationInputOf(args: unknown): { topic: string, channelIdentifiers: readonly string[], tone?: 'neutral' | 'promotional' | 'technical', locale: string, variants: number } {
  const input = args as Record<string, unknown>
  const tone = input['tone']
  return {
    topic: String(input['topic'] ?? ''),
    channelIdentifiers: String(input['channelIdentifiers'] ?? '').split(',').map((entry) => entry.trim()).filter((entry) => entry.length > 0),
    ...(tone === 'neutral' || tone === 'promotional' || tone === 'technical' ? { tone } : {}),
    locale: typeof input['locale'] === 'string' ? input['locale'] : 'zh-CN',
    variants: typeof input['variants'] === 'number' ? input['variants'] : 3,
  }
}

/** draft_week：把一份 brief 铺成一周草稿 / draft_week: spreads one brief into a week of drafts */
function draftWeekTool(bindings: AssistantToolBindings) {
  return defineTool({
    name: 'draft_week',
    description: 'Turn one brief into a week of draft content groups (one per day) on the given channels. 全部是 draft 意图——生成结果先落草稿，不直接排期；之后用 reschedule_post 或 submit_post 再决定何时发。',
    parameters: {
      brief: { type: 'string', required: true, description: '这一周要讲的内容 brief' },
      week: { type: 'number', required: true, description: '周序号（ISO 周）' },
      year: { type: 'number', required: true, description: '年份' },
      channelIds: { type: 'string', required: true, description: '目标渠道 id，逗号分隔' },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 60_000,
    execute: async (args: unknown) => {
      try {
        const input = args as { readonly brief: string, readonly week: number, readonly year: number, readonly channelIds: string }
        const result = await bindings.draftWeek({
          brief: input.brief,
          week: input.week,
          year: input.year,
          channelIds: input.channelIds.split(',').map((entry) => entry.trim()).filter((entry) => entry.length > 0),
        })
        return dataValue(canonicalRecord({ draftGroupIds: [...result.draftGroupIds] }))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}
