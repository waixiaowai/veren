/**
 * Every awaited `fetch` in the panel must judge the response.
 *
 * `fetch` rejects only for network failures, so a call site with just a `catch` treats a 401 as
 * success. The panel shipped that twice — a reply that was never sent vanished silently, and "mark
 * all read" swallowed its own failure.
 *
 * 面板里每个等待响应的 `fetch` 都必须判断响应。
 *
 * `fetch` 只在网络层失败时 reject，因此只有 `catch` 的调用点会把 401 当成成功。面板交付过两次这种缺陷——一条没
 * 发出去的回复静默消失、「全部已读」吞掉了自己的失败。
 */

import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

describe('fetch responses are judged', () => {
  it('leaves no awaited fetch that treats a refusal as success', () => {
    // 跑的是发布前人工也会跑的那份脚本，而不是抄一份逻辑——两者跑同一份才不会漂移。
    // This runs the same script a human runs before a release rather than a copy of its logic, so
    // the two cannot drift apart.
    let output = ''
    let ok = true
    try {
      output = execFileSync(process.execPath, [join(ROOT, 'scripts/check-fetch-status.mjs')], { encoding: 'utf8' })
    } catch (error: unknown) {
      const failed = error as { readonly stdout?: string, readonly stderr?: string }
      output = `${failed.stdout ?? ''}${failed.stderr ?? ''}`
      ok = false
    }
    expect(ok, output).toBe(true)
    expect(output).toContain('judges the response')
  })
})
