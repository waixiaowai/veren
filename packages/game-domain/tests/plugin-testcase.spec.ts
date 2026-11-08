/**
 * Executable assertion acceptance: the three kinds parse strictly, malformed input is
 * rejected with a stable message, an expectation needs at least one criterion and every
 * provided criterion must hold.
 *
 * 可执行断言验收：三种 kind 严格解析，非法输入以稳定信息拒绝，一条期望至少需要一个条件，且给出的每个条件
 * 都必须成立。
 *
 * @module @veren/game-domain/tests/plugin-testcase
 */

import { describe, expect, it } from 'vitest'
import {
  ASSERTION_PARSE_ERROR, assertionsAreMachineCheckable, evaluateExpect, parseAssertions, type AssertionExpect,
} from '../src/index.ts'

/** One valid assertion of each kind. 每种 kind 的一条合法断言。 */
const VALID = [
  { kind: 'tool-result', tool: 'read', args: { path: 'notes.md' }, expect: { contains: 'hello' } },
  { kind: 'file', path: 'summary.md', expect: { regex: '^# ' } },
  { kind: 'host-fact', fact: 'run.pluginScope', field: 'version', expect: { equals: '1.0.0' } },
]

describe('parsing assertions', () => {
  it('accepts the three machine-checkable kinds', () => {
    const parsed = parseAssertions(VALID)
    expect(parsed.map(assertion => assertion.kind)).toEqual(['tool-result', 'file', 'host-fact'])
    expect(assertionsAreMachineCheckable(parsed)).toBe(true)
  })

  it('accepts a file assertion that only requires absence', () => {
    const parsed = parseAssertions([{ kind: 'file', path: 'secret.md', absent: true }])
    expect(parsed).toEqual([{ kind: 'file', path: 'secret.md', absent: true }])
    expect(assertionsAreMachineCheckable(parsed)).toBe(true)
  })

  it('does not count a file assertion that checks nothing as machine-checkable', () => {
    const parsed = parseAssertions([{ kind: 'file', path: 'summary.md' }])
    expect(parsed).toHaveLength(1)
    expect(assertionsAreMachineCheckable(parsed)).toBe(false)
  })

  it('rejects a non-array and a non-object item', () => {
    expect(() => parseAssertions({})).toThrow(ASSERTION_PARSE_ERROR)
    expect(() => parseAssertions([42])).toThrow('invalid-assertions: [0] must be an object')
  })

  it('rejects an unknown kind', () => {
    expect(() => parseAssertions([{ kind: 'shell', command: 'ls' }])).toThrow('unknown kind "shell"')
  })

  it('rejects a missing required field or an empty expectation', () => {
    expect(() => parseAssertions([{ kind: 'tool-result', args: {}, expect: { contains: 'x' } }])).toThrow('[0].tool')
    expect(() => parseAssertions([{ kind: 'file' }])).toThrow('[0].path')
    expect(() => parseAssertions([{ kind: 'host-fact', fact: 'f', expect: { equals: 'x' } }])).toThrow('[0].field')
    expect(() => parseAssertions([{ kind: 'file', path: 'a.md', expect: {} }])).toThrow('must name contains, equals or regex')
  })

  it('rejects an invalid regular expression at parse time', () => {
    expect(() => parseAssertions([{ kind: 'file', path: 'a.md', expect: { regex: '(' } }]))
      .toThrow('must be a valid regular expression')
  })

  it('rejects wrong field types', () => {
    expect(() => parseAssertions([{ kind: 'file', path: 'a.md', absent: 'yes' }])).toThrow('[0].absent')
    expect(() => parseAssertions([{ kind: 'tool-result', tool: 'read', args: { n: { deep: 1 } }, expect: { contains: 'x' } }]))
      .toThrow('[0].args.n')
    expect(() => parseAssertions([{ kind: 'file', path: 'a.md', expect: { contains: 1 } }])).toThrow('[0].expect.contains')
  })

  it('parses an empty list but reports it as not runnable', () => {
    expect(parseAssertions([])).toEqual([])
    expect(assertionsAreMachineCheckable([])).toBe(false)
  })
})

describe('evaluating one expectation', () => {
  it('matches contains, equals and regex individually', () => {
    expect(evaluateExpect('hello world', { contains: 'world' })).toBe(true)
    expect(evaluateExpect('hello world', { contains: 'mars' })).toBe(false)
    expect(evaluateExpect('hello world', { equals: 'hello world' })).toBe(true)
    expect(evaluateExpect('hello world', { equals: 'hello' })).toBe(false)
    expect(evaluateExpect('hello world', { regex: '^hello\\s' })).toBe(true)
    expect(evaluateExpect('hello world', { regex: '^bye' })).toBe(false)
  })

  it('requires every provided criterion to hold', () => {
    const criteria: AssertionExpect = { contains: 'hello', equals: 'hello world', regex: 'world$' }
    expect(evaluateExpect('hello world', criteria)).toBe(true)
    expect(evaluateExpect('hello mars', criteria)).toBe(false)
  })

  it('treats an empty expectation and an invalid regex as a non-match', () => {
    expect(evaluateExpect('anything', {})).toBe(false)
    expect(evaluateExpect('anything', { regex: '(' })).toBe(false)
  })
})
