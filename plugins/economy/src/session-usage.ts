/**
 * The usage bridge's storage side: bind a session to a person and turn the host's
 * cumulative token samples into per-person usage rows.
 *
 * The bridge never guesses who a session spends for. A session without a binding
 * produces no usage row, because attributing it to an arbitrary person would turn
 * an unknown into somebody's debt. A bounded session records only the increment
 * between two cumulative samples, so a restart, a replay or a repeated event
 * cannot count the same tokens twice.
 *
 * 用量桥的存储侧：把会话绑定到人，并把宿主的累计 token 样本变成按人的用量行。
 *
 * 桥从不猜一个会话在替谁花钱。没有绑定的会话不产生用量行，因为把它归给任意一个人会把未知变成某人的债务。
 * 已绑定的会话只记录两次累计样本之间的增量，因此重启、重放或重复事件都不会把同一批 token 计两次。
 *
 * @module @veren/economy/session-usage
 */

import {
  isUsageEmpty, subtractUsage, usageAtLeast, type ModelUsage,
} from '@veren/economy-domain'
import type { EconomySessionBindingEntity, EconomyUsageEntity } from '@veren/economy-store'
import { repositoriesOf, type EconomyRuntime } from './runtime.ts'

/** One session-to-person binding request. 一条会话到人的绑定请求。 */
export interface BindSessionInput {
  readonly sessionId: string
  readonly personId: string
  readonly controllerId: string
}

/** One cumulative sample reported by the host for a bound session. 宿主为一个已绑定会话报告的累计样本。 */
export interface SessionUsageInput {
  readonly sessionId: string
  /** The cumulative usage the host projection reports. 宿主投影报告的累计用量。 */
  readonly cumulative: ModelUsage
  /** Whether the provider actually reported usage for this sample. 提供方是否真的报告了这份样本。 */
  readonly reported: boolean
  readonly questId?: string | undefined
}

/**
 * Bind one session to the person it acts for, or update the binding.
 * @param runtime - the runtime.
 * @param input - the session and its person.
 * @returns the stored binding.
 */
export async function bindSession(
  runtime: EconomyRuntime, input: BindSessionInput,
): Promise<EconomySessionBindingEntity> {
  if (input.sessionId.trim() === '') throw new Error('economy: a session binding needs a session id')
  return await runtime.transaction(async manager => {
    const repos = repositoriesOf(manager)
    const existing = await repos.sessionBindings.findOneBy({ session_id: input.sessionId })
    const now = runtime.now()
    const row: EconomySessionBindingEntity = existing === undefined
      ? {
        session_id: input.sessionId, person_id: input.personId, controller_id: input.controllerId,
        last_uncached_input: 0, last_output: 0, last_cache_read: 0, last_cache_write: 0,
        create_time: now, update_time: now,
      }
      : { ...existing, person_id: input.personId, controller_id: input.controllerId, update_time: now }
    await repos.sessionBindings.save(row)
    return row
  })
}

/**
 * Read one session's binding.
 * @param runtime - the runtime.
 * @param sessionId - the host session id.
 * @returns the binding, or `undefined` when the session is not bound.
 */
export async function sessionBindingOf(
  runtime: EconomyRuntime, sessionId: string,
): Promise<EconomySessionBindingEntity | undefined> {
  return await runtime.repos.sessionBindings.findOneBy({ session_id: sessionId })
}

/**
 * Record the increment one bound session produced.
 * @param runtime - the runtime.
 * @param input - the session and its cumulative sample.
 * @returns the usage row, or `undefined` for an unbound session or an empty increment.
 */
export async function recordSessionUsage(
  runtime: EconomyRuntime, input: SessionUsageInput,
): Promise<EconomyUsageEntity | undefined> {
  return await runtime.transaction(async manager => {
    const repos = repositoriesOf(manager)
    const binding = await repos.sessionBindings.findOneBy({ session_id: input.sessionId })
    if (binding === undefined) return undefined
    const previous: ModelUsage = {
      uncachedInputTokens: binding.last_uncached_input, outputTokens: binding.last_output,
      cacheReadTokens: binding.last_cache_read, cacheWriteTokens: binding.last_cache_write,
    }
    // 会话被清空或重放时累计样本会倒退：以当前样本为新基线，只记「未报告」，不记负成本。
    // A cleared or replayed session moves the cumulative sample backwards: rebase on the current
    // sample and record "unreported" rather than a negative cost.
    const rebased = !usageAtLeast(input.cumulative, previous)
    const delta = input.reported && !rebased ? subtractUsage(input.cumulative, previous) : undefined
    if (delta !== undefined && isUsageEmpty(delta)) return undefined
    const row: EconomyUsageEntity = {
      id: runtime.newId('usage'), owner_id: binding.person_id, session_id: input.sessionId,
      quest_id: input.questId ?? null,
      uncached_input_tokens: delta?.uncachedInputTokens ?? 0, output_tokens: delta?.outputTokens ?? 0,
      cache_read_tokens: delta?.cacheReadTokens ?? 0, cache_write_tokens: delta?.cacheWriteTokens ?? 0,
      reported: delta !== undefined, create_time: runtime.now(),
    }
    await repos.usage.save(row)
    await repos.sessionBindings.save({
      ...binding, update_time: runtime.now(),
      last_uncached_input: input.cumulative.uncachedInputTokens, last_output: input.cumulative.outputTokens,
      last_cache_read: input.cumulative.cacheReadTokens, last_cache_write: input.cumulative.cacheWriteTokens,
    })
    return row
  })
}
