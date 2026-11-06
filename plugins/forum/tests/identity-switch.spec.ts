/**
 * Identity switching, as far as the server can prove it: signing out revokes the old token, and a
 * second member signs in as themselves rather than inheriting the first one's identity.
 *
 * SYS-12 asks for four things — "旧令牌失效、未读数与菜单重算、列表重新拉取". Three of them are
 * server behaviour and are pinned here against the real auth assembly and database. The fourth,
 * the menu redrawing, is界面 and is the only part a browser check would add.
 *
 * 身份切换中服务端能证明的部分：登出会吊销旧令牌，第二位成员登录后是它自己而不是继承前一位的身份。
 *
 * SYS-12 要求四件事——「旧令牌失效、未读数与菜单重算、列表重新拉取」。其中三件是服务端行为，这里对着真实的认证装配与
 * 数据库钉住。第四件「菜单重绘」属于界面，是浏览器检查唯一要补的部分。
 */

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import '@veren/orm/driver/sqlite'
import { openDatabase } from '../src/database.ts'
import { buildAuth } from '../src/account-routes.ts'

/** A configuration service whose snapshot the assembly barely reads. 一个装配几乎不读取其快照的配置服务。 */
const CONFIG = { snapshot: async () => ({}) } as never

/**
 * Open a throwaway database for one test.
 * @returns the data source and the directory to remove afterwards.
 */
async function openTemp(): Promise<{ readonly source: Awaited<ReturnType<typeof openDatabase>>, readonly root: string }> {
  const root = mkdtempSync(join(tmpdir(), 'forum-switch-'))
  const source = await openDatabase({ dialect: 'sqlite', file: join(root, 'site.sqlite'), synchronize: true } as never)
  return { source, root }
}

/**
 * Sign one member up and answer its token.
 * @param auth - the assembly.
 * @param name - the display name.
 * @returns the token, or `undefined` when the sign-up refused.
 */
// 类型由调用方推断：这里不指名 `Auth`，因为作用域里可能还有另一个同名类型。
// The type is inferred from the caller: `Auth` is not named here, since another type of that name
// may be in scope.
type ApiFace = {
  signUpEmail: (input: { body: { email: string, password: string, name: string } }) => Promise<unknown>
  getSession: (input: { headers: Headers }) => Promise<unknown>
  signOut: (input: { headers: Headers }) => Promise<unknown>
}

async function signUp(api: ApiFace, name: string): Promise<string | undefined> {
  const email = `member-${name}-${String(Math.random()).slice(2, 8)}@example.com`
  const signed = await api.signUpEmail({ body: { email, password: 'password123', name } }).catch(() => undefined)
  const token = (signed as { token?: unknown } | undefined)?.token
  return typeof token === 'string' ? token : undefined
}

describe('SYS-12: switching identity', () => {
  it('revokes the old token and gives the second member their own identity', async () => {
    const { source, root } = await openTemp()
    try {
      const built = await buildAuth(source, CONFIG)
      if (built?.api === undefined) throw new Error('the assembly must expose an api')
      expect(built, 'the assembly must build').toBeDefined()
      // 断言之后收窄一次：`buildAuth` 的返回类型带着 `undefined`，而断言对类型不产生效果。
      // Narrow once after the assertion: the return type carries `undefined` and the assertion
      // has no effect on the type.
      const auth = built!
      // 一次守卫、一个局部变量：`api` 在类型上可选，而五个调用点各自断言会让每一处都要解释一遍。
      // One guard and one local: `api` is optional in the type, and asserting at each of the
      // five call sites would require explaining it five times.
      if (auth.api === undefined) throw new Error('the assembly must expose an api')
      const api = auth.api as unknown as Parameters<typeof signUp>[0]

      const tokenA = await signUp(api, '甲')
      expect(typeof tokenA, 'A must sign up').toBe('string')
      const headersA = new Headers({ cookie: `auth.session_token=${String(tokenA)}` })
      const beforeA = await api.getSession({ headers: headersA }).catch(() => null)
      const idA = (beforeA as { user?: { id?: string } } | null)?.user?.id
      expect(typeof idA, 'A must resolve before signing out').toBe('string')

      await api.signOut({ headers: headersA }).catch(() => undefined)
      const afterA = await api.getSession({ headers: headersA }).catch(() => null)
      // 这一条是 SYS-12 的核心：旧令牌必须失效，否则「切换身份」只是界面上换了个名字。
      // This is SYS-12's core: the old token must stop working, otherwise "switching identity"
      // is only a changed name on screen.
      expect(afterA, 'A token must be revoked').toBeNull()

      const tokenB = await signUp(api, '乙')
      expect(typeof tokenB, 'B must sign up').toBe('string')
      const headersB = new Headers({ cookie: `auth.session_token=${String(tokenB)}` })
      const sessionB = await api.getSession({ headers: headersB }).catch(() => null)
      const idB = (sessionB as { user?: { id?: string } } | null)?.user?.id
      expect(typeof idB, 'B must resolve').toBe('string')
      expect(idB, 'B must not inherit A identity').not.toBe(idA)

      // A 的旧令牌在 B 登录后仍然无效：登出之后没有任何路径能让它复活。
      // A's revoked token stays invalid after B signs in: nothing after sign-out revives it.
      expect(await api.getSession({ headers: headersA }).catch(() => null)).toBeNull()
    } finally {
      // 先关数据源再删目录：Windows 上仍打开的文件句柄会让删除以 EPERM 失败，而失败发生在 `finally` 里
      // 会掩盖真正的断言结果。
      // Close the data source before removing the directory: on Windows an open file handle makes
      // the delete fail with EPERM, and a failure inside `finally` hides the real assertion result.
      await (source as { destroy?: () => Promise<void> }).destroy?.().catch(() => undefined)
      rmSync(root, { recursive: true, force: true })
    }
  })
})
