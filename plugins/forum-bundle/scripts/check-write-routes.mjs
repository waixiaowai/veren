/**
 * Check that every write route is reachable by somebody.
 *
 * A POST route that is neither public, nor listed as a member route, nor covered by a permission
 * code answers `errorCode: 2` for every caller including the owner — indistinguishable from a
 * genuine permission refusal. That defect has shipped four times in this project (articles,
 * favourites, attachments, inbox reads), each time because a new write route was added without
 * its matching entry.
 *
 * 检查每条写路由都有人能到达。
 *
 * 一条 POST 路由若既不是公开的、也不在成员清单里、也没有权限码覆盖，它对**任何人**（包括站长）都答 `errorCode: 2`
 * ——与真正的权限拒绝无法区分。这个缺陷在本项目已经出现过四次（文章、收藏、附件、已读），每次都是新增写路由时漏了配套条目。
 *
 * Usage: node scripts/check-write-routes.mjs
 * @module @veren/forum-bundle/check-write-routes
 */

import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

/** The files that declare route rows. 声明路由行的文件。 */
const ROUTE_FILES = [
  'plugins/forum/src/routes.ts',
  'plugins/forum/src/account-routes.ts',
  'plugins/forum/src/service-attachment.ts',
  'plugins/forum/src/service-provider.ts',
  'plugins/forum/src/service-inbox.ts',
]

/** Routes that answer without a session by design. 按设计无需会话即可应答的路由。 */
const PUBLIC_BY_DESIGN = new Set([
  '/api/install/install',
  '/api/login/signup',
  '/api/login/signin',
  '/api/login/oidc_login_submit',
])

/**
 * Read every route row from the declaring files.
 * @returns the rows, each with its method, pattern and whether it is public.
 */
function readRoutes() {
  const rows = []
  for (const relative of ROUTE_FILES) {
    const text = readFileSync(join(ROOT, relative), 'utf8')
    const pattern = /\{\s*(?:key|path):\s*'[^']*',\s*method:\s*'(GET|POST)',\s*(?:pattern:\s*)?'([^']+)',\s*public:\s*(true|false)\s*\}/g
    for (const match of text.matchAll(pattern)) {
      rows.push({ method: match[1], pattern: match[2], public: match[3] === 'true' })
    }
  }
  return rows
}

/**
 * Turn one route pattern into a matcher with `:param` and `**` support.
 * @param pattern - the route pattern.
 * @returns the matcher.
 */
function matcherOf(pattern) {
  const segments = pattern.split('/')
  return candidate => {
    const parts = candidate.split('/')
    for (let index = 0; index < segments.length; index += 1) {
      if (segments[index] === '**') return true
      if (parts[index] === undefined) return false
      if (segments[index].startsWith(':')) continue
      if (segments[index] !== parts[index]) return false
    }
    return segments.length === parts.length
  }
}

/**
 * Read the member-route and coded-route lists from the access package.
 * @returns the two lists, each as matchers.
 */
function readAllowLists() {
  const text = readFileSync(join(ROOT, 'packages/forum-access/src/member-routes.ts'), 'utf8')
  const member = []
  const coded = []
  const rowPattern = /\{\s*method:\s*'(GET|POST)',\s*pattern:\s*'([^']+)'(?:,\s*codes:\s*\[[^\]]*\])?\s*\}/g
  const memberBlock = text.slice(text.indexOf('MEMBER_ROUTE_PATTERNS'), text.indexOf('CODED_ROUTE_PATTERNS'))
  const codedBlock = text.slice(text.indexOf('CODED_ROUTE_PATTERNS'), text.indexOf('function patternMatches'))
  for (const match of memberBlock.matchAll(rowPattern)) member.push({ method: match[1], pattern: match[2] })
  for (const match of codedBlock.matchAll(rowPattern)) coded.push({ method: match[1], pattern: match[2] })
  return { member, coded }
}

const routes = readRoutes()
const { member, coded } = readAllowLists()
const problems = []

for (const route of routes) {
  if (route.method !== 'POST') continue
  if (route.public || PUBLIC_BY_DESIGN.has(route.pattern)) continue
  const inMember = member.some(entry => entry.method === 'POST' && matcherOf(entry.pattern)(route.pattern))
  const inCoded = coded.some(entry => entry.method === 'POST' && matcherOf(entry.pattern)(route.pattern))
  // 运营台路由由 `ADMIN_ROUTE_RULES` 按前缀覆盖，不在本检查范围内。
  // Console routes are covered by `ADMIN_ROUTE_RULES` prefix rules, outside this check.
  if (route.pattern.startsWith('/api/admin/')) continue
  if (!inMember && !inCoded) problems.push(route.pattern)
}

if (problems.length === 0) {
  process.stdout.write(`check-write-routes: every one of ${String(routes.filter(r => r.method === 'POST').length)} write routes is reachable / 每条写路由都有人能到达\n`)
  process.exit(0)
}
process.stdout.write('check-write-routes: these write routes are reachable by nobody / 这些写路由谁都到不了:\n')
for (const pattern of problems) process.stdout.write(`  ${pattern}\n`)
process.exit(1)
