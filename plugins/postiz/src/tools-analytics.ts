/**
 * 指标工具面（模型可调）：读一个渠道的指标序列。取不到指标返回空序列，不报发布失败。
 * The analytics tool face (model-callable): reads one channel's metric series. An
 * unavailable metric answers an empty series — never a publish failure.
 * @module @veren/postiz/tools-analytics
 */
import { defineTool } from '@deepseek-ai/dsh-tools'
import type { MetricSeries } from './domain/contract.ts'
import { OUTPUT_SCHEMA, canonicalRecord, dataValue, renderValue, toErrorValue } from './tools-shared.ts'

/** 指标工具绑定 / the analytics tool bindings */
export interface AnalyticsToolBindings {
  readonly organizationId: string
  readonly series: (channelId: string, days: number | undefined) => Promise<{ readonly series: readonly MetricSeries[], readonly renewed: boolean, readonly days: number }>
}

/** 装配指标工具 / assembles the analytics tools */
export function createPostizAnalyticsTools(bindings: AnalyticsToolBindings): Array<ReturnType<typeof defineTool>> {
  return [channelAnalyticsTool(bindings)]
}

/** channel_analytics：渠道指标（天数夹在 1..90）/ channel_analytics: the channel metrics (days clamped to 1..90) */
function channelAnalyticsTool(bindings: AnalyticsToolBindings) {
  return defineTool({
    name: 'channel_analytics',
    description: 'Read one channel\'s metric series (impressions / followers) for the last N days (1..90, default 7). 渠道不支持指标或平台取不到时返回空序列并说明原因——指标缺失不等于发布失败；令牌临近过期会先自动续期（renewed=true 表示发生了续期）。',
    parameters: {
      channelId: { type: 'string', required: true, description: '渠道 id（list_channels 给出）' },
      days: { type: 'number', description: '天数（1..90，缺省 7）' },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async (args: unknown) => {
      try {
        const input = args as { readonly channelId: string, readonly days?: number }
        const answer = await bindings.series(input.channelId, input.days)
        return dataValue(canonicalRecord({
          days: answer.days,
          renewed: answer.renewed,
          series: answer.series.map((entry) => canonicalRecord({
            label: entry.label,
            percentageChange: entry.percentageChange,
            points: entry.points.map((point) => canonicalRecord({ date: point.date, total: point.total })),
          })),
          ...(answer.series.length === 0 ? { note: '该渠道暂无可读指标（不支持或平台未返回），这不影响发布结果' } : {}),
        }))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}
