/**
 * Every write route must be reachable by somebody.
 *
 * A POST route that is neither public, nor a member route, nor covered by a permission code
 * answers `errorCode: 2` for every caller including the owner — indistinguishable from a genuine
 * permission refusal. That defect has shipped four times in this project (articles, favourites,
 * attachments, inbox reads), each time because a new write route was added without its matching
 * entry in `member-routes.ts`.
 *
 * Four repetitions is the point at which a rule stops being something to remember and becomes
 * something to check.
 *
 * 每条写路由都必须有人能到达。
 *
 * 一条 POST 路由若既不是公开的、也不在成员清单里、也没有权限码覆盖，它对**任何人**（包括站长）都答 `errorCode: 2`
 * ——与真正的权限拒绝无法区分。这个缺陷在本项目出现过四次，每次都是新增写路由时漏了 `member-routes.ts` 里配套的一行。
 *
 * 重复四次，正是「该记住的规则」变成「该检查的规则」的地方。
 */

import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

/**
 * Run one check script as a subprocess and report whether it passed.
 * 以子进程运行一个检查脚本，并报告它是否通过。
 * @param script - the script path, relative to the repository root.
 * @returns whether it exited zero, and what it printed.
 */
function runCheck(script: string): { readonly ok: boolean, readonly output: string } {
  try {
    // 脚本路径相对仓库根给出，因此两种调用形式（bundle 自带的、仓库级的）都从 ROOT 解析。
    // Script paths are given relative to the repository root, so both forms — the bundle's own
    // and the repository-level ones — resolve from ROOT.
    const path = join(ROOT, script)
    const output = execFileSync(process.execPath, [path], { encoding: 'utf8' })
    return { ok: true, output }
  } catch (error: unknown) {
    const failed = error as { readonly stdout?: string, readonly stderr?: string }
    return { ok: false, output: `${failed.stdout ?? ''}${failed.stderr ?? ''}` }
  }
}

describe('write route reachability', () => {
  it('leaves no write route that is reachable by nobody', () => {
    // 用子进程而不是把检查逻辑抄一份：检查脚本是发布前人工也会跑的那份，测试跑同一份才说明两者一致。
    // A subprocess rather than a copied implementation: the script is what a human also runs
    // before a release, and running the same one here is what keeps the two honest.
    const result = runCheck('plugins/forum-bundle/scripts/check-write-routes.mjs')
    expect(result.ok, result.output).toBe(true)
    expect(result.output).toContain('every one of')
  })
})

describe('dead exports', () => {
  it('leaves no export that nothing outside its own file calls', () => {
    // 写完、有类型、有单测却从未被调用的模块，是本项目交付过两次的东西：搜索索引（没人写表）与附件绑定
    // （没人绑定话题）。它们通过所有检查，却不交付任何东西——因此值得一条门禁。
    // A module written, typed and unit-tested but never called is something this project shipped
    // twice: the search index (nobody wrote the table) and the attachment binding (nothing bound
    // a topic). Both passed every check and delivered nothing — hence a gate.
    const result = runCheck('scripts/check-dead-exports.mjs')
    expect(result.ok, result.output).toBe(true)
    expect(result.output).toContain('no unused export')
  })
})
