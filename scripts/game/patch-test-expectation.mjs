/**
 * Patch one test expectation: the wallet's underfunded refusal is now a structured
 * GameError (stable code + machine-readable details) instead of a bare Error, so the
 * concurrency spec must assert the code rather than the bare message.
 *
 * 修正一条测试期望：钱包的余额不足拒绝现在是结构化 GameError（稳定 code + 机器可读字段），不再是裸 Error，
 * 因此并发用例应断言 code 而不是裸消息。
 *
 * Usage: node scripts/game/patch-test-expectation.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs'

const path = 'plugins/game-character/tests/concurrency.spec.ts'
const before = "expect(refusals[0]?.reason).toMatchObject({ message: 'insufficient funds' })"
const after = `expect(refusals[0]?.reason).toMatchObject({
      code: 'GAME_INSUFFICIENT_FUNDS',
      message: expect.stringContaining('insufficient funds'),
    })`
const source = readFileSync(path, 'utf8')
if (!source.includes(before)) throw new Error('the expectation anchor is missing')
writeFileSync(path, source.replace(before, after))
console.log('patched', path)
