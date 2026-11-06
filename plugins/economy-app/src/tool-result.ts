/**
 * 工具结果规整：成功 = `{ ok: true, text }`；结构化 EconomyError = `{ ok: false, code }`。
 *
 * 工具体绝不吞掉失败：经济域抛出的错误码原样透出（ECON_*），其余异常收敛为应用
 * 自己的稳定码 `economy/tool-failed`，两种都带人读说明与可重试标记。
 *
 * Tool-result normalization: success is `{ ok: true, text }`; a structured
 * EconomyError becomes `{ ok: false, code }`.
 *
 * A tool body never swallows a failure: the economy's stable code (ECON_*)
 * passes through unchanged, while any other exception folds into this app's own
 * stable code `economy/tool-failed`; both carry a human-readable message and the
 * retryable flag.
 * @module @veren/economy-app/tool-result
 */
import type { ContentBlock } from '@deepseek-ai/dsh-llm'
import type { Actor } from '@veren/economy'
import { EconomyError, codeOf } from '@veren/economy-domain'
import type { PageScope, ToolOutcome, ToolRefusal, ToolSuccess } from './types.ts'

/** 应用自己的稳定码：非结构化异常 / this app's stable code for a non-structured exception */
export const TOOL_FAILED = 'economy/tool-failed'

/** 成功结果 / a success outcome */
export function ok(text: string): ToolSuccess {
  return { ok: true, text }
}

/** 构造一个稳定码拒绝 / build one stable-code refusal */
export function refusal(code: string, message: string, retryable = false): ToolRefusal {
  return { ok: false, code, message, retryable }
}

/** 未提供主体：写工具必须拒绝（不能替人动钱）/ no actor: a write tool must refuse (never move someone else's money) */
export function actorRefusal(): ToolRefusal {
  return refusal(
    codeOf('forbidden'),
    '本页未提供行为主体（URL 缺少 personId/controllerId），不能替人动钱；请从带主体参数的页面入口打开。/ '
    + 'This page supplied no actor (the url lacks personId/controllerId); no money moves on someone else\'s behalf.',
  )
}

/**
 * 把任意失败规整成结构化拒绝：EconomyError 原码透出，其余收敛为 TOOL_FAILED。
 * Normalize any failure into a structured refusal: an EconomyError keeps its
 * code, everything else folds into TOOL_FAILED.
 * @param error - the caught value.
 * @returns the refusal.
 */
export function refusalOf(error: unknown): ToolRefusal {
  if (error instanceof EconomyError) {
    return refusal(error.code, error.message, error.retryable)
  }
  if (error instanceof Error) return refusal(TOOL_FAILED, error.message)
  return refusal(TOOL_FAILED, String(error))
}

/**
 * 执行一次工具读/写并规整结果。
 * Run one tool read/write and normalize its outcome.
 * @param act - the action body; returns the model-readable text on success.
 * @returns the normalized outcome.
 */
export async function attempt(act: () => Promise<string>): Promise<ToolOutcome> {
  try {
    return ok(await act())
  } catch (error: unknown) {
    return refusalOf(error)
  }
}

/**
 * 需要主体的动作：未提供主体直接拒绝，否则以主体执行。
 * An action that needs the actor: refuse when the page supplied none, otherwise
 * act as that person.
 * @param scope - the page scope.
 * @param act - the action body receiving the actor.
 * @returns the normalized outcome.
 */
export async function withActor(scope: PageScope, act: (actor: Actor) => Promise<string>): Promise<ToolOutcome> {
  const actor = scope.actor
  if (actor === undefined) return actorRefusal()
  return await attempt(async () => await act(actor))
}

/** 输出渲染：规范值 → 模型可读 JSON 文本 / render the canonical value as model-readable JSON text */
export function renderOutcome(_args: unknown, value: unknown): ContentBlock[] {
  return [{ type: 'text', text: JSON.stringify(value) }] as ContentBlock[]
}
