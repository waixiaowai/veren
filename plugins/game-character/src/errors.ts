/**
 * Structured game refusals: a stable code, a machine-readable payload and the
 * HTTP status that belongs to it, so the browser and the tests read the same
 * vocabulary.
 *
 * 结构化游戏拒绝：稳定错误码、机器可读载荷与对应 HTTP 状态，使浏览器与测试读到同一套词汇。
 *
 * @module @veren/game-character/errors
 */

/** Every stable refusal code. 全部稳定拒绝码。 */
export type GameErrorCode =
  | 'GAME_AUTH_REQUIRED'
  | 'GAME_NOT_FOUND'
  | 'GAME_INVALID_INPUT'
  | 'GAME_NOT_OWNER'
  | 'GAME_FORBIDDEN'
  | 'GAME_CONFLICT'
  | 'GAME_ALREADY_SETTLED'
  | 'GAME_SETTLE_CONFLICT'
  | 'GAME_IDEMPOTENCY_MISMATCH'
  | 'GAME_INSUFFICIENT_FUNDS'
  | 'GAME_RULE_REFUSED'
  | 'GAME_RESULT_UNVERIFIED'
  | 'GAME_NOT_INSTALLED'
  /** The host composes no agent-person service, so no identity can be read. 宿主未组合 agent-person 服务，无法读取身份。 */
  | 'GAME_IDENTITY_UNAVAILABLE'
  /** The character's execution plan could not be resolved by the host. 宿主无法解析该角色的执行计划。 */
  | 'GAME_PLAN_UNAVAILABLE'
  /** No real-run runner port is wired, so a trial or test-case run cannot be started honestly. 未接真实运行端口，试用/测试案例无法诚实启动。 */
  | 'GAME_TRIAL_UNAVAILABLE'
  /** The plugin package a version names cannot be resolved in this host, or its version disagrees. 版本点名的插件包在本宿主无法解析，或版本不一致。 */
  | 'GAME_SNAPSHOT_UNAVAILABLE'
  /** The same offer version already has a snapshot with different content. 同一商品版本已有内容不同的快照。 */
  | 'GAME_SNAPSHOT_CONFLICT'

/** The HTTP status each code answers with. 每个错误码对应的 HTTP 状态。 */
const STATUS: Readonly<Record<GameErrorCode, number>> = {
  GAME_AUTH_REQUIRED: 401,
  GAME_NOT_FOUND: 404,
  GAME_INVALID_INPUT: 400,
  GAME_NOT_OWNER: 403,
  GAME_FORBIDDEN: 403,
  GAME_CONFLICT: 409,
  GAME_ALREADY_SETTLED: 409,
  GAME_SETTLE_CONFLICT: 409,
  GAME_IDEMPOTENCY_MISMATCH: 409,
  GAME_INSUFFICIENT_FUNDS: 402,
  GAME_RULE_REFUSED: 422,
  GAME_RESULT_UNVERIFIED: 409,
  GAME_NOT_INSTALLED: 422,
  GAME_IDENTITY_UNAVAILABLE: 503,
  GAME_PLAN_UNAVAILABLE: 503,
  GAME_TRIAL_UNAVAILABLE: 503,
  GAME_SNAPSHOT_UNAVAILABLE: 422,
  GAME_SNAPSHOT_CONFLICT: 409,
}

/** One refusal that survives serialization. 一个可跨序列化保留的拒绝。 */
export class GameError extends Error {
  /**
   * @param code - the stable code.
   * @param message - the human-readable reason.
   * @param details - machine-readable facts, such as the conflicting key.
   */
  constructor(readonly code: GameErrorCode, message: string, readonly details: Readonly<Record<string, unknown>> = {}) {
    super(message)
    this.name = 'GameError'
  }

  /** The HTTP status this refusal answers with. 该拒绝返回的 HTTP 状态。 */
  get status(): number {
    return STATUS[this.code]
  }
}

/** Build one refusal with a stable code. 用稳定错误码构造一个拒绝。 */
export function refuse(code: GameErrorCode, message: string, details: Readonly<Record<string, unknown>> = {}): GameError {
  return new GameError(code, message, details)
}

/** Require a non-empty string. 要求非空字符串。 */
export function requireText(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw refuse('GAME_INVALID_INPUT', `${field} is required`, { field })
  }
  return value.trim()
}

/** Require a positive safe integer. 要求正的安全整数。 */
export function requireCount(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
    throw refuse('GAME_INVALID_INPUT', `${field} must be a positive integer`, { field })
  }
  return value
}
