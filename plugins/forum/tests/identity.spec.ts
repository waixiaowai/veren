/**
 * The identity gateway against a real SQLite database, not a mock.
 *
 * The three defects this file exists for were all silent: a column-name read that
 * yielded `undefined`, a `Number()` on a `Date` that yielded `NaN`, and a guard that
 * treated "no rule" as "no permission". None threw; each just answered 401. A mock would
 * have agreed with all three, so the fixtures here are real tables built by the real
 * schema and read through the real gateway.
 *
 * 身份网关对真实 SQLite 数据库运行，而不是 mock。
 *
 * 本文件存在的理由是三处**静默**缺陷：按列名读得到 `undefined`、对 `Date` 做 `Number()` 得到 `NaN`、把「无规则」
 * 当成「无权限」。三者都不抛错，只是回答 401。mock 会赞同这三者，因此这里的夹具是用真实 schema 建的真实表，并经真实网关读取。
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DataSource } from '@veren/orm'
import '@veren/orm/driver/sqlite'
import { createAuthEntities, getAuthTables } from '@veren/auth-core'
import { FORUM_ENTITIES } from '@veren/forum-store'
import { createAuthGateway, createRoleSeam, readCookie } from '../src/auth-gateway.ts'

/** The cookie auth-core actually sets. auth-core 真正设置的 cookie。 */
const COOKIE = 'auth.session_token'
const TOKEN = 'test-session-token'

/** A data source over a fresh temporary database, seeded with one user and session.
 *  一个指向全新临时数据库的数据源，写入一个用户与会话。 */
interface Fixture {
  readonly source: DataSource
  readonly root: string
}

let fixture: Fixture

beforeEach(async () => {
  const root = mkdtempSync(join(tmpdir(), 'forum-identity-'))
  const source = new DataSource({
    type: 'sqlite',
    filename: join(root, 'forum.sqlite'),
    // 论坛表与 auth-core 表注册在**同一个**数据源上——这正是生产装配的样子，也是角色接缝能查到
    // `member_roles` 的前提。
    // The forum tables and auth-core tables live on one data source — exactly how the
    // production assembly is built, and the precondition for the role seam to reach
    // `member_roles`.
    entities: [...FORUM_ENTITIES, ...createAuthEntities(getAuthTables({}))],
    synchronize: true,
  })
  await source.initialize()
  const now = new Date()
  await source.manager.insert('user', {
    id: 'admin', name: 'admin', email: 'admin@example.com', emailVerified: true,
    image: null, createdAt: now, updatedAt: now,
  })
  // 关键：`datetime` 列写 `Date` 对象，这正是 auth-core 自己的写法。写数字会让解码得到 `NaN`。
  // Key: `datetime` columns take a `Date` object, which is how auth-core itself writes.
  // Writing a number is what decodes to `NaN`.
  await source.manager.insert('session', {
    id: 's-1', token: TOKEN, userId: 'admin',
    expiresAt: new Date(now.getTime() + 3_600_000),
    ipAddress: null, userAgent: null, createdAt: now, updatedAt: now, impersonatedBy: null,
  })
  fixture = { source, root }
})

afterEach(async () => {
  await fixture.source.destroy()
  rmSync(fixture.root, { recursive: true, force: true })
})

describe('cookie parsing', () => {
  it('reads the session token out of a cookie header', () => {
    expect(readCookie(`${COOKIE}=${TOKEN}`, COOKIE)).toBe(TOKEN)
  })

  it('finds the token among other cookies', () => {
    expect(readCookie(`theme=dark; ${COOKIE}=${TOKEN}; lang=zh`, COOKIE)).toBe(TOKEN)
  })

  it('answers null for an absent cookie rather than throwing', () => {
    expect(readCookie(null, COOKIE)).toBeNull()
    expect(readCookie('theme=dark', COOKIE)).toBeNull()
  })
})

describe('session resolution', () => {
  /** The gateway over the fixture's data source. 夹具数据源之上的网关。 */
  const gateway = () => createAuthGateway({ source: () => fixture.source.manager, now: () => Date.now() })

  it('resolves the auth-core user behind a live session', async () => {
    const user = await gateway().userOf(new Headers({ cookie: `${COOKIE}=${TOKEN}` }))
    expect(user).not.toBeNull()
    expect(user?.id).toBe('admin')
    expect(user?.emailVerified).toBe(true)
  })

  it('reads `expiresAt` as an instant, so a live session is not mistaken for an expired one', async () => {
    // 这一条钉的正是 `Number(Date) === NaN` 的缺陷：它会让每个会话都判过期，且不抛任何错。
    // This pins exactly the `Number(Date) === NaN` defect: it made every session look
    // expired and threw nothing.
    const user = await gateway().userOf(new Headers({ cookie: `${COOKIE}=${TOKEN}` }))
    expect(user, 'a session valid for an hour must resolve').not.toBeNull()
  })

  it('refuses an expired session and removes the row on sight', async () => {
    await fixture.source.manager.update('session', { token: TOKEN }, { expiresAt: new Date(Date.now() - 1_000) })
    const user = await gateway().userOf(new Headers({ cookie: `${COOKIE}=${TOKEN}` }))
    expect(user).toBeNull()
    const rows = await fixture.source.manager.find('session', { where: {} })
    expect(rows).toHaveLength(0)
  })

  it('answers null for an unknown token instead of throwing', async () => {
    const user = await gateway().userOf(new Headers({ cookie: `${COOKIE}=no-such-token` }))
    expect(user).toBeNull()
  })

  it('answers null for a request without a cookie', async () => {
    expect(await gateway().userOf(new Headers())).toBeNull()
  })

  it('reads the user id from the entity property, which is what the ORM decodes', async () => {
    // 按列名 `user_id` 取会得到 `undefined`，用户就永远查不到——这是第二处静默缺陷。
    // Reading the column `user_id` yields `undefined` and the user never resolves — the
    // second silent defect.
    const user = await gateway().userOf(new Headers({ cookie: `${COOKIE}=${TOKEN}` }))
    expect(user?.id).toBe('admin')
  })
})

describe('role seam', () => {
  it('answers empty grants for a member the role tables do not know', async () => {
    const grants = await createRoleSeam(() => fixture.source.manager).grants('u_nobody' as never)
    expect(grants).toEqual({ roles: [], permissions: [] })
  })

  it('answers empty grants rather than throwing when the database is closed', async () => {
    const grants = await createRoleSeam(() => undefined).grants('u_admin' as never)
    expect(grants).toEqual({ roles: [], permissions: [] })
  })
})
