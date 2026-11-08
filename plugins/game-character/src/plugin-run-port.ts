/**
 * The frozen runner port and its input builder: one signature serves both a bounded trial and a
 * test-case execution. Character never starts a Run itself — it builds the exact policy and
 * version spec the runner must assemble, hands them over, and stores the real run/goal ids that
 * come back. A missing port means 503 rather than an invented run id.
 *
 * 冻结的运行器端口及其输入构造：同一条签名同时服务受限试用与测试案例执行。角色侧绝不自己启动 Run——它构造
 * 运行器必须装配的精确政策与版本声明并交出去，再保存回来的真实 run/goal id。端口缺失即 503，而不是编造 run id。
 *
 * @module @veren/game-character/plugin-run-port
 */

import type { EntityManager } from '@veren/orm'
import type { TestCaseAssertion } from '@veren/game-domain'
import { refuse } from './errors.ts'
import { readOffer, readVersion } from './plugin-drafts.ts'
import { policyOfOfferRow } from './plugin-publishing.ts'
import type { OfferPolicy } from './plugin-rules.ts'
import type { OfferVersionSpec, PluginPermissionFact, PluginToolFact } from './plugin-facts.ts'

/** The two kinds of run the character side may ask a runner to start. 角色侧可请求运行器启动的两种运行。 */
export type PluginRunKind = 'trial' | 'testcase'

/** What the character side asks a real runner to start; frozen for the runner seam. 角色侧请求真实运行器启动的内容；运行器接缝的冻结形状。 */
export interface TrialRunnerInput {
  readonly kind: PluginRunKind
  /** Present when `kind` is 'trial'. `kind` 为 trial 时存在。 */
  readonly trialId?: string
  /** Present when `kind` is 'testcase'. `kind` 为 testcase 时存在。 */
  readonly testCaseId?: string
  readonly personId: string
  readonly offerName: string
  readonly version: string
  readonly workspace: string
  readonly policy: OfferPolicy
  readonly versionSpec: OfferVersionSpec
  /** The executable assertions a test-case run must check; absent for a trial. 测试案例运行必须检查的可执行断言。 */
  readonly assertions?: readonly TestCaseAssertion[]
}

/** The frozen port a real runner implements; character never starts a Run itself. 真实运行器实现的冻结端口；角色侧绝不自己启动 Run。 */
export interface TrialRunnerPort {
  /** Start one bounded run and return its real run and goal ids. 启动一次受限运行并返回真实 run 与 goal id。 */
  startTrial(input: TrialRunnerInput): Promise<{ readonly runId: string; readonly goalId: string }>
}

/** One run request before the policy and version spec are resolved. 解析政策与版本声明之前的一次运行请求。 */
export interface RunnerRequest {
  readonly kind: PluginRunKind
  readonly trialId?: string
  readonly testCaseId?: string
  readonly personId: string
  readonly offerName: string
  readonly version: string
  readonly workspace: string
  /** The executable assertions a test-case run must check; absent for a trial. 测试案例运行必须检查的可执行断言。 */
  readonly assertions?: readonly TestCaseAssertion[]
}

/** Parse one version row into the frozen version spec the runner consumes. 把版本行解析为运行器消费的冻结版本声明。 */
export function versionSpecOf(row: {
  readonly version: string; readonly tools_json: string; readonly skills_json: string; readonly permissions_json: string
  readonly compatibility_json: string; readonly known_issues_json: string; readonly changes: string
  readonly issues_json: string; readonly test_evidence_json: string; readonly token_cost: number; readonly upgrade_advice: string
}): OfferVersionSpec {
  const read = <T>(text: string, fallback: T): T => {
    try {
      return JSON.parse(text) as T
    } catch {
      return fallback
    }
  }
  const compatibility = read<{ readonly dsh?: unknown }>(row.compatibility_json, {})
  return {
    version: row.version, tools: read<readonly PluginToolFact[]>(row.tools_json, []),
    skills: read<OfferVersionSpec['skills']>(row.skills_json, []),
    permissions: read<PluginPermissionFact>(row.permissions_json, {
      writesOutsideWorkspace: false, credentials: [], network: [], externalWrites: false, declared: false,
    }),
    compatibility: { dsh: typeof compatibility.dsh === 'string' ? compatibility.dsh : '' },
    knownIssues: read<readonly string[]>(row.known_issues_json, []), changes: row.changes,
    issues: read<readonly string[]>(row.issues_json, []), testEvidence: read<readonly string[]>(row.test_evidence_json, []),
    tokenCost: Number(row.token_cost), upgradeAdvice: row.upgrade_advice,
  }
}

/**
 * Build the frozen runner input for one trial or test-case run: the exact offer policy and the
 * declared version spec, so the runner assembles precisely what the buyer/test author saw.
 * 为一次试用或测试案例运行构造冻结输入：精确的商品政策与已声明版本，让运行器装配的正是买方/案例作者所见。
 * @param manager - the character transaction/manager the offer and version live in.
 * @param request - the run request identity and workspace.
 * @returns the frozen input handed to `TrialRunnerPort.startTrial`.
 */
export async function runnerInputOf(manager: EntityManager, request: RunnerRequest): Promise<TrialRunnerInput> {
  const offer = await readOffer(manager, request.offerName)
  if (offer === undefined) throw refuse('GAME_NOT_FOUND', `no plugin offer ${request.offerName}`, { offerName: request.offerName })
  const versionRow = await readVersion(manager, request.offerName, request.version)
  if (versionRow === undefined) {
    throw refuse('GAME_RULE_REFUSED', `plugin ${request.offerName} has no version ${request.version}`, { offerName: request.offerName, version: request.version })
  }
  return {
    ...request, policy: policyOfOfferRow(offer), versionSpec: versionSpecOf(versionRow),
  }
}
