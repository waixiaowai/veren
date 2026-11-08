/**
 * 通知正文的构造：把宿主事实整理成 `station-notice` 工作流要求的
 * `{ title, body }` 载荷。
 *
 * 这里只有纯函数：不读服务、不写日志、不碰存储。每个构造器都把"发生了什么"
 * 说清楚，但绝不臆造没有的事实——拿不到标题就只说 id，拿不到摘要就不提摘要。
 *
 * The notice text: turns host facts into the `{ title, body }` payload the
 * `station-notice` workflow requires.
 *
 * Pure functions only: no service reads, no logging, no storage. Each builder
 * states what happened and never invents a fact it was not given — a missing
 * title degrades to the id, a missing summary simply goes unmentioned.
 *
 * @module @veren/mail-notify/payload
 */

/** 站内通知正文允许的正文上限（字符）。超长摘要在源头截断，不靠渠道兜底。 / The body length cap (characters); long summaries truncate here, not in the channel. */
const BODY_SUMMARY_CAP = 600

/** 一条通知的载荷，恰好是 `station-notice` 的 schema。 / One notice payload — exactly the `station-notice` schema. */
export interface NoticePayload {
  /** 通知标题 / the notice subject */
  readonly title: string
  /** 通知正文 / the notice body */
  readonly body: string
}

/** 任务完成时通知所需的全部事实。 / Every fact a task-completion notice needs. */
export interface TaskCompletionFacts {
  /** 任务 id / the task id */
  readonly taskId: string
  /** 任务标题；缺失时正文只说 id / the task title; absent means the body names the id only */
  readonly title?: string
  /** 完成摘要（调用方给的完成证据）/ the completion summary (the caller's evidence) */
  readonly summary?: string
  /** 产出物引用，原样列出 / artifact references, listed verbatim */
  readonly artifacts?: readonly string[]
}

/**
 * 截断过长文本并说明已截断，使读者知道正文不是全文。
 * Truncate an over-long text and say so, so the reader knows this is not the whole text.
 *
 * @param text - 原始文本 / the original text
 * @param cap - 上限字符数 / the character cap
 * @returns 需要时截断后的文本 / the text, truncated when it exceeded the cap
 */
export function truncate(text: string, cap: number): string {
  if (text.length <= cap) return text
  return `${text.slice(0, cap)}…（已截断，原长 ${text.length} 字符 / truncated, ${text.length} chars total）`
}

/**
 * 构造任务完成通知。
 * Build the task-completion notice.
 *
 * @param facts - 任务完成事实 / the completion facts
 * @returns 通知载荷 / the notice payload
 */
export function taskCompletionNotice(facts: TaskCompletionFacts): NoticePayload {
  const label = facts.title === undefined ? `任务 ${facts.taskId}` : `任务「${facts.title}」`
  const lines = [`${label} 已完成。`]
  if (facts.summary !== undefined && facts.summary.length > 0) {
    lines.push('', truncate(facts.summary, BODY_SUMMARY_CAP))
  }
  if (facts.artifacts !== undefined && facts.artifacts.length > 0) {
    lines.push('', '产出物：', ...facts.artifacts.map((artifact) => `- ${artifact}`))
  }
  return { title: `任务完成：${facts.title ?? facts.taskId}`, body: lines.join('\n') }
}
