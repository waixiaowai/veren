/**
 * 插件配置（@deepseek-ai/schemastery）：宽限窗、扫描周期与队列节拍。
 * The plugin config (@deepseek-ai/schemastery): the grace window, the sweep
 * cadence and the queue cadence.
 * @module @veren/postiz/config
 */
import z from '@deepseek-ai/schemastery'

/** 运行时配置形状 / the runtime config shape */
export interface PostizConfig {
  /** 补偿扫描的宽限窗（毫秒，缺省 5 分钟）/ the compensation sweep's grace window (ms, default 5 minutes) */
  graceMs: number
  /** 补偿扫描周期（毫秒，缺省 1 小时）/ the compensation sweep's cadence (ms, default 1 hour) */
  sweepIntervalMs: number
  /** effects 泵的 kick 节拍（毫秒，缺省 2s）/ the effects pump's kick cadence (ms, default 2s) */
  kickIntervalMs: number
}

/** schemastery 配置声明 / the schemastery declaration */
export const Config: z<PostizConfig> = z.object({
  graceMs: z.number().default(5 * 60_000).description('补偿扫描宽限窗（毫秒）/ the compensation sweep grace window (ms)'),
  sweepIntervalMs: z.number().default(60 * 60_000).description('补偿扫描周期（毫秒）/ the compensation sweep cadence (ms)'),
  kickIntervalMs: z.number().default(2_000).description('effects 泵 kick 节拍（毫秒）/ the effects pump kick cadence (ms)'),
})

/** 直接可用的运行时默认（测试装配用）/ ready-to-use runtime defaults (test assembly) */
export const DEFAULTS: PostizConfig = { graceMs: 5 * 60_000, sweepIntervalMs: 60 * 60_000, kickIntervalMs: 2_000 }
