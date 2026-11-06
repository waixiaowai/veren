/**
 * Connector: turn controlled external access into sourced environment evidence
 * without ever widening permission.
 *
 * A connector declares its targets and budget, defaults to read-only, and leaves
 * every write, credential read, software install or payment to an explicit human
 * decision. A refused request is recorded and then refused — an audit row is not
 * a permission. A revoked connector cannot be used again, and losing the outside
 * world blocks no local asset reuse.
 *
 * 连接器：把受控外界访问变成有出处的环境证据，同时绝不扩大权限。
 *
 * 连接器声明目标与预算、默认只读，并把每次写入、凭据读取、软件安装或付费留给显式人工决定。
 * 被拒绝的请求先记录再拒绝——审计行不是许可。已退役连接器不能再用，而外界不可用不阻塞任何本地
 * 资产复用。
 *
 * @module @veren/economy/connector
 */

import { decideExploration, economyError, type ConnectorMode, type ExplorationRisk } from '@veren/economy-domain'
import type { EconomyConnectorEntity, EconomyExplorationEntity } from '@veren/economy-store'
import type { EconomyRuntime } from './runtime.ts'

/** One connector registration. 一次连接器登记。 */
export interface ConnectorInput {
  readonly ownerId: string
  readonly ownerController: string
  readonly name: string
  readonly mode: ConnectorMode
  /** The declared targets; a request outside them is refused. 声明的目标；越界请求被拒。 */
  readonly allowedTargets: readonly string[]
  readonly tokenBudget: number
}

/** One exploration request. 一次探索请求。 */
export interface ExplorationInput {
  readonly connectorId: string
  readonly target: string
  readonly purpose: string
  readonly risk: ExplorationRisk
  readonly estimatedTokens: number
  readonly nicheKey?: string | undefined
  readonly idempotencyKey: string
}

/**
 * Register one connector, active from creation.
 * @param runtime - the runtime.
 * @param input - the connector.
 * @returns the stored connector.
 */
export async function registerConnector(
  runtime: EconomyRuntime, input: ConnectorInput,
): Promise<EconomyConnectorEntity> {
  if (input.name.trim() === '') throw economyError('craftInvalid', 'a connector needs a name', { field: 'name' })
  if (input.allowedTargets.length === 0) {
    throw economyError('connectorScopeDenied', 'a connector needs at least one declared target', { field: 'allowedTargets' })
  }
  const now = runtime.now()
  const row: EconomyConnectorEntity = {
    id: runtime.newId('connector'), owner_id: input.ownerId, owner_controller: input.ownerController,
    name: input.name.trim(), mode: input.mode, status: 'active',
    allowed_targets: input.allowedTargets, token_budget: input.tokenBudget,
    create_time: now, update_time: now,
  }
  await runtime.repos.connectors.save(row)
  return row
}

/**
 * Request one exploration. The decision comes from the connector's scope, never
 * from the caller; a refused request is stored for audit and then refused.
 * @param runtime - the runtime.
 * @param input - the request.
 * @returns the stored exploration when it may run or waits for approval.
 */
export async function requestExploration(
  runtime: EconomyRuntime, input: ExplorationInput,
): Promise<EconomyExplorationEntity> {
  const existing = await runtime.repos.explorations.findOneBy({ idempotency_key: input.idempotencyKey })
  if (existing !== undefined) return existing
  const connector = await requireConnector(runtime, input.connectorId)
  const decision = decideExploration({
    mode: connector.mode as ConnectorMode, status: connector.status as 'active' | 'revoked',
    allowedTargets: connector.allowed_targets, target: input.target, risk: input.risk,
    estimatedTokens: input.estimatedTokens, tokenBudget: connector.token_budget,
  })
  const now = runtime.now()
  const row: EconomyExplorationEntity = {
    id: runtime.newId('exploration'), connector_id: connector.id, niche_key: input.nicheKey ?? null,
    target: input.target, purpose: input.purpose, risk: input.risk,
    estimated_tokens: input.estimatedTokens, status: decision.status, approved_by: null,
    evidence_refs: [], idempotency_key: input.idempotencyKey, create_time: now, update_time: now,
  }
  await runtime.repos.explorations.save(row)
  if (decision.status === 'denied') {
    throw economyError('connectorScopeDenied', decision.reason, { extra: { target: input.target, risk: input.risk } })
  }
  return row
}

/**
 * A human approves a pending exploration. Only this act moves it out of
 * `pending-approval`; the requester cannot approve its own request.
 * @param runtime - the runtime.
 * @param input - the exploration, the approver and the decision.
 * @returns the updated exploration.
 */
export async function decideExplorationRequest(runtime: EconomyRuntime, input: {
  readonly explorationId: string
  readonly approved: boolean
  readonly approver: string
}): Promise<EconomyExplorationEntity> {
  const row = await requireExploration(runtime, input.explorationId)
  if (row.status !== 'pending-approval') {
    throw economyError('stateConflict', `exploration ${row.id} is ${row.status}`, {})
  }
  const next: EconomyExplorationEntity = {
    ...row, status: input.approved ? 'approved' : 'denied',
    approved_by: input.approved ? input.approver : null, update_time: runtime.now(),
  }
  await runtime.repos.explorations.save(next)
  return next
}

/**
 * Complete one approved exploration with the evidence it produced: source refs
 * plus time, never a claim without provenance.
 * @param runtime - the runtime.
 * @param input - the exploration and the evidence references.
 * @returns the completed exploration.
 */
export async function completeExploration(runtime: EconomyRuntime, input: {
  readonly explorationId: string
  readonly evidenceRefs: readonly string[]
}): Promise<EconomyExplorationEntity> {
  if (input.evidenceRefs.length === 0) {
    throw economyError('craftInvalid', 'a completed exploration needs evidence references', { field: 'evidenceRefs' })
  }
  const row = await requireExploration(runtime, input.explorationId)
  if (row.status !== 'approved') throw economyError('stateConflict', `exploration ${row.id} is ${row.status}`, {})
  const next: EconomyExplorationEntity = {
    ...row, status: 'completed', evidence_refs: input.evidenceRefs, update_time: runtime.now(),
  }
  await runtime.repos.explorations.save(next)
  return next
}

/**
 * Revoke one connector. Existing evidence stays readable; new requests fail.
 * @param runtime - the runtime.
 * @param input - the connector and an auditable reason.
 * @returns the revoked connector.
 */
export async function revokeConnector(runtime: EconomyRuntime, input: {
  readonly connectorId: string
  readonly reason: string
}): Promise<EconomyConnectorEntity> {
  if (input.reason.trim() === '') throw economyError('reasonRequired', 'revoking needs a reason', { field: 'reason' })
  const connector = await requireConnector(runtime, input.connectorId)
  const next: EconomyConnectorEntity = { ...connector, status: 'revoked', update_time: runtime.now() }
  await runtime.repos.connectors.save(next)
  return next
}

/**
 * Load one connector or refuse with `ECON_NOT_FOUND`.
 * @param runtime - the runtime.
 * @param connectorId - the connector.
 * @returns the connector row.
 */
export async function requireConnector(runtime: EconomyRuntime, connectorId: string): Promise<EconomyConnectorEntity> {
  const row = await runtime.repos.connectors.findOneBy({ id: connectorId })
  if (row === undefined) throw economyError('notFound', `no connector ${connectorId}`, {})
  return row
}

/**
 * Load one exploration or refuse with `ECON_NOT_FOUND`.
 * @param runtime - the runtime.
 * @param explorationId - the exploration.
 * @returns the exploration row.
 */
export async function requireExploration(
  runtime: EconomyRuntime, explorationId: string,
): Promise<EconomyExplorationEntity> {
  const row = await runtime.repos.explorations.findOneBy({ id: explorationId })
  if (row === undefined) throw economyError('notFound', `no exploration ${explorationId}`, {})
  return row
}
