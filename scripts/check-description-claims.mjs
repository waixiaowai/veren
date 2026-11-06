/**
 * Check that a page description never names a capability the API does not serve.
 *
 * Four console descriptions said things like "审核与删除都以编号为目标" while the site served no
 * audit or delete route at all. A description is what a model reads before deciding what it can do
 * here — an overstatement turns into a confident 404, or into a promise made to a person that
 * nothing behind it can keep.
 *
 * 检查页面描述从不指名 API 并不提供的能力。
 *
 * 四条运营台描述曾写着「审核与删除都以编号为目标」，而站点根本没有审核或删除路由。描述是模型决定「在这里能做什么」
 * 之前读到的东西——言过其实会变成一次理直气壮的 404，或者变成一个没有任何东西能兑现的、对人作出的承诺。
 *
 * Usage: node scripts/check-description-claims.mjs
 * @module @veren/scripts/check-description-claims
 */

import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/**
 * Capabilities that only exist when a matching write route does.
 *
 * Each entry maps a word a description might use to the route pattern that must exist for the word
 * to be true.
 * 只有当对应写路由存在时才成立的能力。
 *
 * 每一项把一个描述里可能出现的词映射到「必须存在、这个词才算真的」那条路由模式。
 */
const CLAIMS = [
  { word: '审核', route: '/api/admin/topic/review' },
  { word: '删除', route: '/api/admin/topic/delete' },
  { word: '禁言', route: '/api/admin/user/mute' },
  { word: '裁决', route: '/api/admin/user-report/judge' },
  { word: '保存', route: '/api/admin/setting/update' },
]

/**
 * Read every route pattern the site serves.
 * @returns the patterns.
 */
function servedRoutes() {
  const text = readFileSync(join(ROOT, 'plugins/forum/src/routes.ts'), 'utf8')
  return [...text.matchAll(/pattern: '([^']+)'/g)].map(match => match[1])
}

/**
 * Read every page description, with the page key it belongs to.
 * @returns one entry per description.
 */
function descriptions() {
  const text = readFileSync(join(ROOT, 'plugins/forum-app/src/pages.ts'), 'utf8')
  return [...text.matchAll(/metaOf\('([^']+)', '([^']*)'/g)].map(match => ({ key: match[1], text: match[2] }))
}

const routes = servedRoutes()
const problems = []

for (const description of descriptions()) {
  for (const claim of CLAIMS) {
    if (!description.text.includes(claim.word)) continue
    if (routes.includes(claim.route)) continue
    // 「尚未实现」这类说明正是诚实写法，不算承诺。
    // Wording such as "尚未实现" is the honest form, not a promise.
    if (/尚未实现|只读|没有注册/.test(description.text)) continue
    problems.push(`${description.key}: says "${claim.word}" but ${claim.route} is not served`)
  }
}

if (problems.length === 0) {
  process.stdout.write(`check-description-claims: every description matches what the API serves (${String(descriptions().length)} pages) / 每条描述都与 API 相符\n`)
  process.exit(0)
}
process.stdout.write('check-description-claims: these descriptions promise routes the site does not serve / 这些描述承诺了站点没有的路由:\n')
for (const problem of problems) process.stdout.write(`  ${problem}\n`)
process.exit(1)
