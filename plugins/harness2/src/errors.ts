/**
 * @veren/harness2 结构化错误：稳定 code + 机器可读字段。
 * misconfiguration fails loud：配置/产物错误不吞成成功，也不抛裸字符串。
 *
 * @veren/harness2 structured errors: stable code + machine-readable fields.
 * Misconfiguration fails loud — config/artifact errors never degrade to
 * success and never throw a bare string.
 *
 * @module @veren/harness2/errors
 */
import type { CatalogWarningCode, ScoreWarningCode, UnavailableCode } from './types.ts'

/** 所有结构化错误的稳定码集合 / the closed set of stable error codes. */
export type Harness2ErrorCode =
  | 'RUNS_ROOT_UNREADABLE' | 'RUNS_ROOT_NOT_CONFIGURED'
  | 'UNIT_NOT_FOUND' | 'EPISODE_NOT_FOUND' | 'NAMESPACE_AMBIGUOUS'
  | 'SUMMARY_CORRUPT' | 'RUN_IDENTITY_MISMATCH'
  | 'CATALOG_IO_ERROR' | 'RECURSION_INCOMPLETE'
  | 'SCORE_NO_GRADED' | 'COMPARE_NEEDS_TWO_UNITS'
  | 'UNSUPPORTED_MODE' | 'CONFIG_INVALID'

/** 结构化错误基类 / structured error base. */
export class Harness2Error extends Error {
  readonly code: Harness2ErrorCode
  readonly details: Readonly<Record<string, string | number | boolean | null>>

  constructor(code: Harness2ErrorCode, message: string, details: Readonly<Record<string, string | number | boolean | null>> = {}) {
    super(message)
    this.name = 'Harness2Error'
    this.code = code
    this.details = details
  }
}

/** 运行根未配置：config 没给 runsRoot / the runs root was never configured. */
export function runsRootNotConfigured(): Harness2Error {
  return new Harness2Error('RUNS_ROOT_NOT_CONFIGURED', 'runsRoot is not configured / 未配置运行根目录')
}

/** 运行根不可读 / the runs root cannot be read. */
export function runsRootUnreadable(root: string, cause: string): Harness2Error {
  return new Harness2Error('RUNS_ROOT_UNREADABLE', `runs root unreadable / 运行根不可读: ${root}`, { root, cause })
}

/** 单元不存在 / a unit key does not exist. */
export function unitNotFound(unitId: string): Harness2Error {
  return new Harness2Error('UNIT_NOT_FOUND', `unit not found / 单元不存在: ${unitId}`, { unitId })
}

/** 任务不存在 / an episode key does not exist. */
export function episodeNotFound(unitId: string, taskSlug: string): Harness2Error {
  return new Harness2Error('EPISODE_NOT_FOUND', `episode not found / 任务不存在: ${unitId}/${taskSlug}`, { unitId, taskSlug })
}

/** 对照至少需要两个单元 / compare needs at least two units. */
export function compareNeedsTwoUnits(): Harness2Error {
  return new Harness2Error('COMPARE_NEEDS_TWO_UNITS', 'compare requires at least two units / 对照至少需要两个单元')
}

/** 把告警/不可用码窄化为结构化字段 / narrow a warning code into a structured field. */
export function asFieldCode(code: CatalogWarningCode | ScoreWarningCode | UnavailableCode): string {
  return code
}
