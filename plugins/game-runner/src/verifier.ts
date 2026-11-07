/**
 * The deterministic verifier: a goal's acceptance items name observable files, so
 * a run passes only when every named file exists in its workspace and is not
 * empty. Anything open to judgement is refused rather than guessed: unknown
 * acceptance text fails with an explicit "needs human" evidence line.
 *
 * 确定性验收器：目标的验收项指名可观察文件，因此只有工作区里每个文件都存在且非空才算通过。
 * 任何需要判断的内容都不猜：未知验收文本以明确的"需人工"证据行失败。
 *
 * @module @veren/game-runner/verifier
 */

import { stat } from 'node:fs/promises'
import { isAbsolute, resolve } from 'node:path'
import type { DispatchInput, Verifier } from '@veren/game-kernel'

/** One acceptance item resolved against a workspace. 相对工作区解析后的一个验收项。 */
export interface AcceptanceTarget {
  /** The workspace the item is relative to. 验收项相对的工作区。 */
  readonly workspace: string
  /** The item's file path. 验收项的文件路径。 */
  readonly path: string
}

/** The verifier's settings. 验收器配置。 */
export interface FileVerifierSettings {
  /** Base workspace when the goal names none. 目标未指定时的工作区。 */
  readonly cwd: string
}

/**
 * Read one acceptance item as a file target, or refuse it as needing a human.
 * @param item - the acceptance text.
 * @param workspace - the run's workspace.
 * @returns the target, or undefined when the item is not a file claim.
 */
export function targetOf(item: string, workspace: string): AcceptanceTarget | undefined {
  const trimmed = item.trim()
  const path = trimmed.startsWith('file:') ? trimmed.slice(5).trim() : trimmed
  if (path === '' || path.includes('\n') || /\s/u.test(path)) return undefined
  return { workspace, path }
}

/** The file-existence verifier. 文件存在性验收器。 */
export class FileVerifier implements Verifier {
  /** @param settings - the workspace fallback. */
  constructor(private readonly settings: FileVerifierSettings) {}

  /**
   * Judge one observed run against its acceptance items.
   * @param input - the run and its goal.
   * @returns whether every file claim holds, with per-item evidence.
   */
  async verify(input: DispatchInput): Promise<{ readonly passed: boolean; readonly evidence: readonly string[] }> {
    const workspace = input.goal.workspace.trim() === '' ? this.settings.cwd : input.goal.workspace
    const evidence: string[] = []
    let passed = true
    for (const item of input.goal.acceptance) {
      const target = targetOf(item, workspace)
      if (target === undefined) {
        passed = false
        evidence.push(`needs human: ${item}`)
        continue
      }
      const outcome = await this.check(target)
      if (!outcome.ok) passed = false
      evidence.push(outcome.line)
    }
    return { passed, evidence }
  }

  /**
   * Check one file target.
   * @param target - the target.
   * @returns whether it holds and the evidence line.
   */
  private async check(target: AcceptanceTarget): Promise<{ readonly ok: boolean; readonly line: string }> {
    const absolute = isAbsolute(target.path) ? target.path : resolve(target.workspace, target.path)
    try {
      const info = await stat(absolute)
      if (!info.isFile() || info.size === 0) {
        return { ok: false, line: `not a non-empty file: ${target.path}` }
      }
      return { ok: true, line: `file present: ${target.path} (${String(info.size)} bytes)` }
    } catch {
      return { ok: false, line: `missing: ${target.path}` }
    }
  }
}
