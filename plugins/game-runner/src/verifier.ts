/**
 * The deterministic verifier: acceptance items name files inside the authorised
 * workspace, and a run passes only when each named file is a regular non-empty file
 * inside that workspace that is new or changed since the pre-dispatch snapshot and
 * satisfies every content rule the item declares (`contains:`, `json-field:`).
 * A change alone is never enough for an item that declares content; anything open to
 * judgement is refused rather than guessed, and a path that escapes the workspace,
 * an absolute path, a `..` segment or a reparse point fails with an explicit line.
 *
 * 确定性验收器：验收项指名授权工作区内的文件，只有当每个文件都是工作区内、运行前快照中不存在或已变化的非空普通文件，
 * 且满足该项声明的全部内容规则（`contains:`、`json-field:`）时才通过。声明了内容的验收项，仅“文件变了”绝不算通过；
 * 任何需要判断的内容都不猜；逃出工作区、绝对路径、含 `..` 的路径或重解析点都以明确证据行失败。
 *
 * @module @veren/game-runner/verifier
 */

import { lstat, readFile } from 'node:fs/promises'
import type { Stats } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import {
  hashFile, isInside, isInsideReal, type DispatchInput, type SnapshotFile, type Verifier, type WorkspaceSnapshot,
} from '@veren/game-kernel'

/** The largest file whose content is read for a rule; bigger files are not guessed. 规则可读内容的最大字节数；更大的文件不猜。 */
const MAX_CONTENT_BYTES = 1024 * 1024

/** What one acceptance item asks for. 一个验收项要求的内容。 */
export type AcceptanceKind = 'file' | 'absent' | 'human'

/**
 * One deterministic content rule that must hold for the named file.
 * 指名文件必须满足的一条确定性内容规则。
 */
export type ContentRule =
  /** The decoded text must contain this exact substring. 解码后的文本必须包含这段确切子串。 */
  | { readonly kind: 'contains'; readonly text: string }
  /** The file must be JSON and the dotted field must exist and be non-null. 文件必须是 JSON，且点分字段存在且不为 null。 */
  | { readonly kind: 'json-field'; readonly field: string }

/** One parsed acceptance item. 解析后的一个验收项。 */
export interface AcceptanceItem {
  readonly kind: AcceptanceKind
  readonly path: string
  /** The deterministic content rules the file must satisfy; absent when none were declared. 文件必须满足的确定性内容规则；未声明时为空。 */
  readonly rules?: readonly ContentRule[]
}

/** The verifier's settings. 验收器配置。 */
export interface FileVerifierSettings {
  /** Base workspace when the goal names none. 目标未指定时的工作区。 */
  readonly cwd: string
}

/**
 * Parse one acceptance item.
 *
 * Accepted grammar, clauses separated by `|`:
 * - `file:path` or a bare `path` — the file must be new or changed since dispatch;
 * - `contains:some text` — the file must contain that text;
 * - `json-field:a.b` — the file must be JSON with that non-null field;
 * - `absent:path` — the file must not exist;
 * - `human:reason` — explicitly needs an authorised human, never passes automatically.
 * Anything else (free text, unknown clauses, a rule without a file) is also `human`.
 *
 * 解析一个验收项。文法如上：`|` 分隔子句；文件名子句加内容子句；其余（自由文本、未知子句、没有文件的规则）
 * 一律标为 `human`，绝不自动通过。
 * @param item - the acceptance text.
 * @returns the parsed item.
 */
export function parseAcceptance(item: string): AcceptanceItem {
  const trimmed = item.trim()
  const [head = '', ...clauses] = trimmed.split('|').map(part => part.trim())
  const rules = parseRules(clauses)
  if (rules === undefined) return { kind: 'human', path: trimmed }
  if (head.startsWith('human:')) return { kind: 'human', path: head.slice('human:'.length).trim() === '' ? trimmed : head.slice('human:'.length).trim() }
  if (head.startsWith('absent:')) {
    if (rules.length > 0) return { kind: 'human', path: trimmed }
    return { kind: 'absent', path: head.slice('absent:'.length).trim() }
  }
  const path = head.startsWith('file:') ? head.slice('file:'.length).trim() : head
  if (path === '' || /\s/u.test(path)) return { kind: 'human', path: trimmed }
  return rules.length === 0 ? { kind: 'file', path } : { kind: 'file', path, rules }
}

/** Parse the trailing rule clauses; undefined means an unknown clause a human must judge. 解析尾部规则子句；undefined 表示未知子句，需人工判断。 */
function parseRules(clauses: readonly string[]): readonly ContentRule[] | undefined {
  const rules: ContentRule[] = []
  for (const clause of clauses) {
    if (clause.startsWith('contains:')) {
      const text = clause.slice('contains:'.length).trim()
      if (text === '') return undefined
      rules.push({ kind: 'contains', text })
      continue
    }
    if (clause.startsWith('json-field:')) {
      const field = clause.slice('json-field:'.length).trim()
      if (!/^[\w.-]+$/u.test(field)) return undefined
      rules.push({ kind: 'json-field', field })
      continue
    }
    return undefined
  }
  return rules
}

/**
 * Resolve one relative path against a workspace, refusing absolute paths and escapes.
 * @param workspace - the authorised workspace root.
 * @param path - the relative path from the acceptance item.
 * @returns the absolute path, or a refusal reason.
 */
export function resolveInside(workspace: string, path: string): { readonly ok: true; readonly absolute: string } | { readonly ok: false; readonly reason: string } {
  if (isAbsolute(path)) return { ok: false, reason: 'absolute-path' }
  if (path.split(/[\\/]/u).includes('..')) return { ok: false, reason: 'path-escape' }
  const absolute = resolve(workspace, path)
  if (!isInside(workspace, absolute)) return { ok: false, reason: 'path-escape' }
  return { ok: true, absolute }
}

/** The file-existence verifier. 文件存在性验收器。 */
export class FileVerifier implements Verifier {
  /** @param settings - the workspace fallback. */
  constructor(private readonly settings: FileVerifierSettings) {}

  /**
   * Judge one observed run against its acceptance items and its snapshot.
   * @param input - the run and its goal.
   * @param snapshot - the workspace as it was just before dispatch.
   * @returns whether every check holds, with per-item evidence.
   */
  async verify(input: DispatchInput, snapshot: WorkspaceSnapshot | undefined): Promise<{ readonly passed: boolean; readonly evidence: readonly string[] }> {
    const workspace = resolve(input.goal.workspace.trim() === '' ? this.settings.cwd : input.goal.workspace)
    if (snapshot === undefined) {
      return { passed: false, evidence: ['no pre-dispatch snapshot: this run cannot prove it wrote anything'] }
    }
    const evidence: string[] = []
    let passed = true
    for (const item of input.goal.acceptance) {
      const outcome = await this.check(parseAcceptance(item), workspace, snapshot)
      if (!outcome.ok) passed = false
      evidence.push(outcome.line)
    }
    return { passed, evidence }
  }

  /**
   * Run one acceptance check: lexical containment, then physical link refusal, then
   * the deterministic content rules.
   * 执行一个验收检查：先词法包含，再拒绝物理链接，最后是确定性内容规则。
   */
  private async check(item: AcceptanceItem, workspace: string, snapshot: WorkspaceSnapshot): Promise<{ readonly ok: boolean; readonly line: string }> {
    if (item.kind === 'human') return { ok: false, line: `needs human: ${item.path}` }
    const resolved = resolveInside(workspace, item.path)
    if (!resolved.ok) return { ok: false, line: `refused (${resolved.reason}): ${item.path}` }
    if (await linkedInPath(workspace, resolved.absolute)) return { ok: false, line: `refused (symlink): ${item.path}` }
    const info = await lstat(resolved.absolute).catch(() => undefined)
    const before = snapshot.files.find(file => file.path === relativePath(workspace, resolved.absolute))
    if (item.kind === 'absent') return this.checkAbsent(info, before, item.path)
    if (info === undefined) return { ok: false, line: `missing: ${item.path}` }
    if (info.isSymbolicLink()) return { ok: false, line: `refused (symlink): ${item.path}` }
    if (!(await isInsideReal(workspace, resolved.absolute))) return { ok: false, line: `refused (path-escape): ${item.path}` }
    return await this.checkWritten(resolved.absolute, info, before, item)
  }

  /** A file that must not exist after the run. 运行后必须不存在的文件。 */
  private checkAbsent(info: Stats | undefined, before: SnapshotFile | undefined, path: string): { readonly ok: boolean; readonly line: string } {
    if (info === undefined) return { ok: true, line: `absent as required: ${path}` }
    if (info.isSymbolicLink()) return { ok: false, line: `still present (a link): ${path}` }
    return { ok: false, line: `still present: ${path}${before === undefined ? '' : ' (was already there)'}` }
  }

  /** A file that must exist, be non-empty, be new or changed and satisfy its rules. 必须存在、非空、新增或已变化并满足其规则的文件。 */
  private async checkWritten(absolute: string, info: Stats, before: SnapshotFile | undefined, item: AcceptanceItem): Promise<{ readonly ok: boolean; readonly line: string }> {
    if (!info.isFile() || info.size === 0) return { ok: false, line: `not a non-empty file: ${item.path}` }
    const change = before === undefined ? 'written this run' : await changedLine(absolute, info, before)
    if (change === undefined) return { ok: false, line: `unchanged since dispatch: ${item.path}` }
    const failure = await contentFailure(absolute, info, item)
    if (failure !== undefined) return { ok: false, line: `${failure}: ${item.path}` }
    return { ok: true, line: `${change}: ${item.path} (${String(info.size)} bytes)` }
  }
}

/** Whether one file is new or really changed since the snapshot. 一个文件相对快照是否新增或确实变化。 */
async function changedLine(absolute: string, info: Stats, before: SnapshotFile): Promise<string | undefined> {
  if (before.size !== info.size || before.mtimeMs !== Math.round(info.mtimeMs)) return 'changed this run'
  const now = await hashFile(absolute)
  if (now !== undefined && before.hash !== '' && now !== before.hash) return 'changed this run'
  return undefined
}

/** Refuse a link anywhere between the workspace root and the file. 拒绝工作区根到文件之间任何位置上的链接。 */
async function linkedInPath(workspace: string, absolute: string): Promise<boolean> {
  const parts = relative(workspace, absolute).split(sep).filter(part => part !== '')
  let current = resolve(workspace)
  for (const part of parts) {
    current = join(current, part)
    const info = await lstat(current).catch(() => undefined)
    if (info === undefined) return false
    if (info.isSymbolicLink()) return true
  }
  return false
}

/**
 * Judge the declared content rules; undefined means they all hold (or none exist).
 * 判定已声明的全部内容规则；undefined 表示全部成立（或没有规则）。
 */
async function contentFailure(absolute: string, info: Stats, item: AcceptanceItem): Promise<string | undefined> {
  const rules = item.rules ?? []
  if (rules.length === 0) return undefined
  if (info.size > MAX_CONTENT_BYTES) return `content too large to verify (max ${String(MAX_CONTENT_BYTES)} bytes)`
  const bytes = await readFile(absolute).catch(() => undefined)
  if (bytes === undefined) return 'unreadable'
  const text = bytes.toString('utf8')
  for (const rule of rules) {
    const failure = ruleFailure(rule, text)
    if (failure !== undefined) return `content rule failed (${failure})`
  }
  return undefined
}

/** Judge one content rule against the file text. 对文件文本判定一条内容规则。 */
function ruleFailure(rule: ContentRule, text: string): string | undefined {
  if (rule.kind === 'contains') return text.includes(rule.text) ? undefined : `contains:${rule.text}`
  const parsed = parseJson(text)
  if (parsed === undefined) return 'json-field: invalid json'
  return readField(parsed, rule.field) === undefined ? `json-field:${rule.field}` : undefined
}

/** A parsed JSON value, shaped instead of `any`. 解析后的 JSON 值，用形状而不是 `any` 表达。 */
type JsonValue = string | number | boolean | null | readonly JsonValue[] | { readonly [key: string]: JsonValue }

/** Parse one text as JSON, or undefined when it is not JSON. 把一段文本解析为 JSON；不是 JSON 时为空。 */
function parseJson(text: string): JsonValue | undefined {
  try {
    return JSON.parse(text) as JsonValue
  } catch {
    return undefined
  }
}

/** Read one dotted field from a JSON value; undefined when it is absent or null. 从 JSON 值读取一个点分字段；缺失或为 null 时为空。 */
function readField(value: JsonValue, field: string): JsonValue | undefined {
  let current: JsonValue | undefined = value
  for (const part of field.split('.')) {
    if (current === undefined) return undefined
    current = childOf(current, part)
  }
  return current === null ? undefined : current
}

/** Read one object member of a JSON value; arrays and scalars have none. 读取 JSON 值的一个对象成员；数组与标量没有成员。 */
function childOf(value: JsonValue, part: string): JsonValue | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined
  return (value as { readonly [key: string]: JsonValue })[part]
}

/** Read one absolute file path as a workspace-relative path with forward slashes. 把绝对路径读成相对工作区的正斜杠路径。 */
function relativePath(workspace: string, absolute: string): string {
  return relative(workspace, absolute).split(sep).join('/')
}
