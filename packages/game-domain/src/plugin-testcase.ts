/**
 * Executable test-case assertions: the three machine-checkable kinds a published test
 * case may carry — a real tool call result, a delivered file, or a kernel fact — plus the
 * strict parser that turns stored JSON into them. A malformed assertion is rejected at
 * parse time with a stable message instead of being silently skipped, so a test case can
 * never claim a check it will not really perform.
 *
 * 可执行测试案例断言：已发布测试案例可携带的三种机器可检断言——真实工具调用结果、交付文件、内核事实——以及
 * 把存储 JSON 变成它们的严格解析器。非法断言在解析期以稳定信息拒绝，而不是静默跳过，因此案例永远无法声称一个
 * 它不会真正执行的检查。
 *
 * @module @veren/game-domain/plugin-testcase
 */

/** What one observed value must satisfy; every provided criterion must hold. 一个观测值必须满足什么；给出的每条都必须成立。 */
export interface AssertionExpect {
  readonly contains?: string
  readonly equals?: string
  /** A JavaScript regular-expression source, validated when parsed. 解析时校验的 JavaScript 正则源码。 */
  readonly regex?: string
}

/** One executable assertion of a test case. 测试案例的一条可执行断言。 */
export type TestCaseAssertion =
  | {
    readonly kind: 'tool-result'
    /** The real tool name to call. 要调用的真实工具名。 */
    readonly tool: string
    readonly args: Readonly<Record<string, string | number | boolean>>
    readonly expect: AssertionExpect
  }
  | {
    readonly kind: 'file'
    /** The path inside the run's restricted workspace. 运行受限工作区内的路径。 */
    readonly path: string
    /** When true the file must not exist; otherwise it must exist. 为真时文件必须不存在；否则必须存在。 */
    readonly absent?: boolean
    readonly expect?: AssertionExpect
  }
  | {
    readonly kind: 'host-fact'
    /** The kernel fact kind, e.g. `run.pluginScope`. 内核事实种类，例如 `run.pluginScope`。 */
    readonly fact: string
    /** The field of that fact to compare. 该事实中要比较的字段。 */
    readonly field: string
    readonly expect: AssertionExpect
  }

/** The stable prefix every parse failure carries. 每次解析失败都带的稳定前缀。 */
export const ASSERTION_PARSE_ERROR = 'invalid-assertions'

/** One plain JSON object as the parser sees it. 解析器看到的一个普通 JSON 对象。 */
type JsonRecord = Readonly<Record<string, unknown>>

/**
 * Parse one stored assertion list; anything malformed is rejected, never repaired.
 * 解析一份存储的断言列表；任何非法内容都被拒绝，绝不被修复。
 * @param value - the stored JSON value (unknown until proven otherwise). 存储的 JSON 值（在证明前未知）。
 * @returns the validated assertions; an empty list is valid but not runnable. 校验后的断言；空列表合法但不可运行。
 * @throws Error with the stable `invalid-assertions` prefix when the shape is wrong. 形状不对时抛带稳定前缀的错误。
 */
export function parseAssertions(value: unknown): readonly TestCaseAssertion[] {
  if (!Array.isArray(value)) throw invalid('list', 'must be an array')
  return value.map((item, index) => parseAssertion(item, `[${String(index)}]`))
}

/** Whether a parsed list can be executed as it stands. 解析后的列表能否直接执行。 */
export function assertionsAreMachineCheckable(list: readonly TestCaseAssertion[]): boolean {
  return list.length > 0 && list.every(isMachineCheckable)
}

/**
 * Whether one observed value satisfies one expectation. An empty expectation matches
 * nothing, and an invalid regular expression is a non-match rather than a throw.
 * 一个观测值是否满足一条期望。空期望不匹配任何东西，非法正则视为不匹配而不是抛错。
 * @param observed - the observed text. 观测到的文本。
 * @param expect - the criteria to satisfy. 要满足的条件。
 * @returns true only when every provided criterion holds. 仅当给出的每条条件都成立时为真。
 */
export function evaluateExpect(observed: string, expect: AssertionExpect): boolean {
  const results: boolean[] = []
  if (expect.contains !== undefined) results.push(observed.includes(expect.contains))
  if (expect.equals !== undefined) results.push(observed === expect.equals)
  if (expect.regex !== undefined) results.push(regexMatches(observed, expect.regex))
  return results.length > 0 && results.every(Boolean)
}

/** Parse one assertion item by its kind. 按 kind 解析一条断言。 */
function parseAssertion(item: unknown, at: string): TestCaseAssertion {
  const record = asRecord(item, at)
  const kind = record['kind']
  if (kind === 'tool-result') return parseToolResult(record, at)
  if (kind === 'file') return parseFile(record, at)
  if (kind === 'host-fact') return parseHostFact(record, at)
  throw invalid(`${at}.kind`, `unknown kind ${describe(kind)}`)
}

/** Parse one `tool-result` assertion. 解析一条 `tool-result` 断言。 */
function parseToolResult(record: JsonRecord, at: string): TestCaseAssertion {
  return {
    kind: 'tool-result',
    tool: requiredText(record, 'tool', at),
    args: parseArgs(record['args'], `${at}.args`),
    expect: requiredExpect(record['expect'], `${at}.expect`),
  }
}

/** Parse one `file` assertion. 解析一条 `file` 断言。 */
function parseFile(record: JsonRecord, at: string): TestCaseAssertion {
  const absent = record['absent']
  if (absent !== undefined && typeof absent !== 'boolean') throw invalid(`${at}.absent`, 'must be a boolean')
  const expect = optionalExpect(record['expect'], `${at}.expect`)
  return {
    kind: 'file', path: requiredText(record, 'path', at),
    ...absent === undefined ? {} : { absent },
    ...expect === undefined ? {} : { expect },
  }
}

/** Parse one `host-fact` assertion. 解析一条 `host-fact` 断言。 */
function parseHostFact(record: JsonRecord, at: string): TestCaseAssertion {
  return {
    kind: 'host-fact',
    fact: requiredText(record, 'fact', at),
    field: requiredText(record, 'field', at),
    expect: requiredExpect(record['expect'], `${at}.expect`),
  }
}

/** Parse a tool-argument record of scalars. 解析只含标量的工具参数对象。 */
function parseArgs(value: unknown, at: string): Readonly<Record<string, string | number | boolean>> {
  const record = asRecord(value, at)
  const args: Record<string, string | number | boolean> = {}
  for (const [key, item] of Object.entries(record)) {
    if (typeof item !== 'string' && typeof item !== 'number' && typeof item !== 'boolean') {
      throw invalid(`${at}.${key}`, 'must be a string, number or boolean')
    }
    args[key] = item
  }
  return args
}

/** Parse one required expectation. 解析一条必填期望。 */
function requiredExpect(value: unknown, at: string): AssertionExpect {
  const expect = optionalExpect(value, at)
  if (expect === undefined) throw invalid(at, 'is required')
  return expect
}

/** Parse one optional expectation. 解析一条可选期望。 */
function optionalExpect(value: unknown, at: string): AssertionExpect | undefined {
  if (value === undefined) return undefined
  const expect = expectOf(asRecord(value, at), at)
  if (expect === undefined) throw invalid(at, 'must name contains, equals or regex')
  return expect
}

/** Read the criteria of one expectation, rejecting wrong types and invalid regex. 读取一条期望的条件，拒绝错误类型与非法正则。 */
function expectOf(record: JsonRecord, at: string): AssertionExpect | undefined {
  const contains = optionalText(record, 'contains', at)
  const equals = optionalText(record, 'equals', at)
  const regex = optionalText(record, 'regex', at)
  if (regex !== undefined) assertRegex(regex, `${at}.regex`)
  if (contains === undefined && equals === undefined && regex === undefined) return undefined
  return {
    ...contains === undefined ? {} : { contains },
    ...equals === undefined ? {} : { equals },
    ...regex === undefined ? {} : { regex },
  }
}

/** Read one required non-empty string field. 读取一个必填的非空字符串字段。 */
function requiredText(record: JsonRecord, key: string, at: string): string {
  const value = record[key]
  if (typeof value !== 'string' || value.trim() === '') throw invalid(`${at}.${key}`, 'must be a non-empty string')
  return value
}

/** Read one optional non-empty string field. 读取一个可选的非空字符串字段。 */
function optionalText(record: JsonRecord, key: string, at: string): string | undefined {
  const value = record[key]
  if (value === undefined) return undefined
  if (typeof value !== 'string' || value === '') throw invalid(`${at}.${key}`, 'must be a non-empty string')
  return value
}

/** Whether an unknown value is a plain JSON object. 一个未知值是否为普通 JSON 对象。 */
function isJsonRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Narrow an unknown value to a plain object, rejecting arrays and null. 把未知值收窄为普通对象，拒绝数组与 null。 */
function asRecord(value: unknown, at: string): JsonRecord {
  if (!isJsonRecord(value)) throw invalid(at, 'must be an object')
  return value
}

/** Whether one parsed assertion really checks something. 一条解析后的断言是否真的检查了什么。 */
function isMachineCheckable(assertion: TestCaseAssertion): boolean {
  if (assertion.kind !== 'file') return true
  return assertion.absent === true || assertion.expect !== undefined
}

/** Compile one regular expression source, rejecting an invalid one. 编译一个正则源码，拒绝非法正则。 */
function assertRegex(source: string, at: string): void {
  try {
    void new RegExp(source)
  } catch {
    throw invalid(at, 'must be a valid regular expression')
  }
}

/** Test one regular expression source without letting an invalid one throw. 测试一个正则源码，非法正则不抛错。 */
function regexMatches(observed: string, source: string): boolean {
  try {
    return new RegExp(source).test(observed)
  } catch {
    return false
  }
}

/** Build one stable parse error. 构造一个稳定的解析错误。 */
function invalid(at: string, reason: string): Error {
  return new Error(`${ASSERTION_PARSE_ERROR}: ${at} ${reason}`)
}

/** Describe an unknown kind value for the error message. 为错误信息描述一个未知的 kind 值。 */
function describe(value: unknown): string {
  return typeof value === 'string' ? JSON.stringify(value) : typeof value
}
