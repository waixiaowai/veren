/**
 * The ecosystem's stable error table and the one structured error that carries it.
 *
 * Docs `errors.md` is the single source of truth: the union type is derived from
 * the table, so a code cannot exist in one place and be missing in the other.
 * `retryable` describes the condition, never the request: a stale quote can
 * succeed after re-confirming, an exhausted license never can.
 *
 * 生态稳定错误表，以及携带它们的唯一结构化错误。
 *
 * 文档 `errors.md` 是唯一事实来源：联合类型由表派生，因此一个码不可能只存在于一处。
 * `retryable` 描述的是**条件**而不是请求：过期报价重新确认后可以成功，用完的授权永远不行。
 *
 * @module @veren/economy-domain/errors
 */

import type { AccountId, HoldId, PersonId, QuestId } from './ids.ts'

/**
 * The complete error table. Keys are stable; `code` is what crosses the wire.
 * 完整错误表。键是稳定的；`code` 是跨线上传的那一个。
 */
export const ECONOMY_ERRORS = {
  /** Available balance is below the amount the operation needs. 可用余额低于操作所需金额。 */
  insufficientFunds: { code: 'ECON_INSUFFICIENT_FUNDS', retryable: false, module: 'ledger' },
  /** Amount is zero, negative, fractional or outside the safe integer range. 金额为零、负数、小数或超出安全整数范围。 */
  amountInvalid: { code: 'ECON_AMOUNT_INVALID', retryable: false, module: 'ledger' },
  /** The hold was already settled, released, or its amount differs. 冻结已结算、已释放，或金额不符。 */
  holdConflict: { code: 'ECON_HOLD_CONFLICT', retryable: false, module: 'ledger' },
  /** The entity is in a state that forbids the requested transition. 实体处于禁止该转移的状态。 */
  stateConflict: { code: 'ECON_STATE_CONFLICT', retryable: false, module: 'domain' },
  /** The caller is not the current claimant of the quest. 调用方不是该任务的当前接取者。 */
  notClaimant: { code: 'ECON_NOT_CLAIMANT', retryable: false, module: 'quest' },
  /** The quote expired or the listing changed price. 报价过期或目录条目改价。 */
  priceStale: { code: 'ECON_PRICE_STALE', retryable: true, module: 'market' },
  /** The license is revoked, expired or its version is delisted. 授权被撤销、过期或其版本已下架。 */
  licenseInactive: { code: 'ECON_LICENSE_INACTIVE', retryable: false, module: 'rights' },
  /** A use-count license has no remaining uses. 次数型授权没有剩余次数。 */
  usesExhausted: { code: 'ECON_USES_EXHAUSTED', retryable: false, module: 'rights' },
  /** A skill declares a tool dependency the owner does not hold. 技能声明了所有者未持有的道具依赖。 */
  dependencyMissing: { code: 'ECON_DEPENDENCY_MISSING', retryable: false, module: 'mount' },
  /** A person action exceeds the VC allowance its user granted. 人的动作超出了用户授予的 VC 额度。 */
  allowanceExceeded: { code: 'ECON_ALLOWANCE_EXCEEDED', retryable: false, module: 'patron' },
  /** The period's model-token budget is spent. 本周期的模型 token 预算已用尽。 */
  tokenBudgetExceeded: { code: 'ECON_TOKEN_BUDGET_EXCEEDED', retryable: false, module: 'policy' },
  /** A user must approve this action before it charges anything. 该动作需要用户批准后才能扣款。 */
  userApprovalRequired: { code: 'ECON_USER_APPROVAL_REQUIRED', retryable: false, module: 'patron' },
  /** The reviewer authored or shares a controller with a party of the task. 审核者本人是任务一方或与其共控制主体。 */
  conflictOfInterest: { code: 'ECON_CONFLICT_OF_INTEREST', retryable: false, module: 'settlement' },
  /** A production order is missing its artifact, dependencies or evidence. 生产单缺少产物、依赖或证据。 */
  craftInvalid: { code: 'ECON_CRAFT_INVALID', retryable: false, module: 'craft' },
  /** The caller may not read or write the target across subjects. 跨主体调用方无权读写目标。 */
  forbidden: { code: 'ECON_FORBIDDEN', retryable: false, module: 'global' },
  /** The request carries no acting identity at all. 请求没有携带任何执行主体身份。 */
  identityRequired: { code: 'ECON_IDENTITY_REQUIRED', retryable: false, module: 'global' },
  /** A filter or cursor is malformed. 筛选或游标不合法。 */
  queryInvalid: { code: 'ECON_QUERY_INVALID', retryable: false, module: 'global' },
  /** A risk action carries no auditable reason. 风险处置没有可审计的原因。 */
  reasonRequired: { code: 'ECON_REASON_REQUIRED', retryable: false, module: 'policy' },
  /** The write side is down because persistence is unavailable. 持久化不可用，写面整体不可用。 */
  storageUnavailable: { code: 'ECON_STORAGE_UNAVAILABLE', retryable: true, module: 'ledger' },
  /** An order or settlement is waiting for recovery; do not create a new one. 订单或结算等待恢复，不要新建。 */
  recoveryRequired: { code: 'ECON_RECOVERY_REQUIRED', retryable: true, module: 'market' },
  /** Publishing funded then failed to expose the quest; the hold was released. 冻结成功但任务公开失败；冻结已解冻。 */
  questPublishFailed: { code: 'ECON_QUEST_PUBLISH_FAILED', retryable: false, module: 'quest' },
  /** No record with that id. 不存在该 id 的记录。 */
  notFound: { code: 'ECON_NOT_FOUND', retryable: false, module: 'global' },
  /** A candidate trial reached its preset loss ceiling. 候选试验达到预设损失上限。 */
  trialBudgetExceeded: { code: 'ECON_TRIAL_BUDGET_EXCEEDED', retryable: false, module: 'evolution' },
  /** Environment, acceptance or cost evidence cannot be compared. 环境、验收或成本证据不可比。 */
  evidenceIncomparable: { code: 'ECON_EVIDENCE_INCOMPARABLE', retryable: false, module: 'evolution' },
  /** External access is out of scope or lacks human approval. 外部访问越权或缺少人工批准。 */
  connectorScopeDenied: { code: 'ECON_CONNECTOR_SCOPE_DENIED', retryable: false, module: 'connector' },
} as const

/** One key of the error table. 错误表的一个键。 */
export type EconomyErrorKind = keyof typeof ECONOMY_ERRORS

/** The stable string code of one kind. 某一种类的稳定字符串码。 */
export type EconomyErrorCode = (typeof ECONOMY_ERRORS)[EconomyErrorKind]['code']

/**
 * Resolve the stable code of a kind.
 * @param kind - the table key.
 * @returns its string code.
 */
export function codeOf(kind: EconomyErrorKind): EconomyErrorCode {
  return ECONOMY_ERRORS[kind].code
}

/**
 * Resolve a string code back to its table key.
 * @param code - the wire code.
 * @returns the matching key, or `undefined` for a code outside the table.
 */
export function kindOf(code: string): EconomyErrorKind | undefined {
  for (const [kind, entry] of Object.entries(ECONOMY_ERRORS)) {
    if (entry.code === code) return kind as EconomyErrorKind
  }
  return undefined
}

/**
 * Whether a failure of this kind may succeed once its condition is fixed.
 * @param kind - the table key.
 * @returns the table's retry flag.
 */
export function isRetryable(kind: EconomyErrorKind): boolean {
  return ECONOMY_ERRORS[kind].retryable
}

/** Extra context a failure may carry for logs and audit; never rendered to users. 失败可携带的额外上下文，仅供日志与审计。 */
export interface EconomyErrorDetails {
  /** The account the failure is about. 相关账户。 */
  readonly accountId?: AccountId | undefined
  /** The hold the failure is about. 相关冻结。 */
  readonly holdId?: HoldId | undefined
  /** The quest the failure is about. 相关任务。 */
  readonly questId?: QuestId | undefined
  /** The person the failure is about. 相关人员。 */
  readonly personId?: PersonId | undefined
  /** The machine-readable field path of a validation failure. 校验失败的机器可读字段路径。 */
  readonly field?: string | undefined
  /** Any further machine-readable detail. 其余机器可读明细。 */
  readonly extra?: Readonly<Record<string, string | number | boolean>> | undefined
}

/**
 * The one error every economy operation fails with.
 * 经济操作统一的失败错误。
 */
export class EconomyError extends Error {
  /** The table key this failure came from. 该失败对应的表键。 */
  readonly kind: EconomyErrorKind
  /** The stable string code. 稳定字符串码。 */
  readonly code: EconomyErrorCode
  /** Structured context for logs and audit. 供日志与审计的结构化上下文。 */
  readonly detail: EconomyErrorDetails

  /**
   * @param kind - the table key naming the failure.
   * @param message - already-localised, directly displayable text.
   * @param detail - optional structured context.
   */
  constructor(kind: EconomyErrorKind, message: string, detail: EconomyErrorDetails = {}) {
    super(message)
    this.name = 'EconomyError'
    this.kind = kind
    this.code = ECONOMY_ERRORS[kind].code
    this.detail = detail
  }

  /** Whether retrying can succeed once the condition is fixed. 条件修复后重试能否成功。 */
  get retryable(): boolean {
    return ECONOMY_ERRORS[this.kind].retryable
  }
}

/**
 * Build one structured failure.
 * @param kind - the table key.
 * @param message - the localised reason.
 * @param detail - optional structured context.
 * @returns the error to throw.
 */
export function economyError(kind: EconomyErrorKind, message: string, detail: EconomyErrorDetails = {}): EconomyError {
  return new EconomyError(kind, message, detail)
}

/**
 * Narrow an arbitrary thrown value to the ecosystem's structured error.
 * @param error - the caught value.
 * @returns the `EconomyError`, or `undefined` when it is something else.
 */
export function asEconomyError(error: unknown): EconomyError | undefined {
  return error instanceof EconomyError ? error : undefined
}
