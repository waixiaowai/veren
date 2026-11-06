/**
 * The forum application's composition: the pages it really registers, on real
 * registry services.
 *
 * The page count is the thing worth proving here. `ALL_PAGES` is a list; a page only
 * exists when the application registry knows it, and the gap between "the list is
 * right" and "the registry knows it" is exactly where an application silently ships
 * an empty menu.
 *
 * 论坛应用的装配：它真正登记的页面，落在真实的注册服务上。
 *
 * 这里值得证明的是页面数量。`ALL_PAGES` 只是一份清单；页面只有应用注册表知道它才存在，而「清单对」与「注册表知道」
 * 之间的差额，正是应用静默交付一个空菜单的地方。
 */

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import * as Storage from '@deepseek-ai/dsh-storage'
import * as StorageJson from '@deepseek-ai/dsh-storage-json'
import * as StorageDomain from '@deepseek-ai/dsh-storage-domain'
import AppRegistryPlugin from '@veren/app-registry'
import PageRegistryPlugin from '@veren/page-registry'
import type { AppId } from '@veren/app-registry'
import { FORUM_APP_DEFINITION, FORUM_APP_ID, FORUM_PAGES } from '../src/catalog.ts'
import { ALL_PAGES, UNREGISTERED_EXPLICITLY } from '../src/pages.ts'

/** The application id as the registry's branded type. 应用 id，取注册表的 brand 类型。 */
const APP_ID = FORUM_APP_ID as AppId

/**
 * Boot the services the application registers into.
 *
 * The page registry keeps its instance index in a storage domain, so the storage trio
 * is part of the real composition — a bare context would leave the registry waiting
 * for a service and registering nothing.
 * 启动应用登记进去的那些服务。
 *
 * 页面注册表把实例索引放在存储域里，因此存储三件套是真实装配的一部分——裸上下文会让注册表等服务，什么也不登记。
 * @returns the context and the temporary root the storage wrote to.
 */
async function bootRegistries(): Promise<{ ctx: Context, root: string }> {
  const root = mkdtempSync(join(tmpdir(), 'forum-app-composition-'))
  const ctx = new Context()
  await ctx.plugin(Storage.default)
  await ctx.plugin(StorageJson, { root })
  await ctx.plugin(StorageDomain, { backend: 'json' })
  await ctx.plugin(AppRegistryPlugin)
  await ctx.plugin(PageRegistryPlugin)
  return { ctx, root }
}

/**
 * Register the application the way its plugin does, without a forum service.
 * 按插件的方式登记应用，但不带论坛服务。
 * @param ctx - the context holding the registries.
 * @returns the disposers, so cleanup runs in reverse order.
 */
function registerApp(ctx: Context): readonly (() => void)[] {
  const disposers: (() => void)[] = []
  disposers.push(ctx.apps.register(FORUM_APP_DEFINITION, ctx))
  const pages = ctx.apps.pages(APP_ID, ctx)
  for (const entry of ALL_PAGES) disposers.push(pages.register(entry.body, entry.meta))
  return disposers
}

describe('application composition', () => {
  it('hands every page it lists to the application registry', async () => {
    const { ctx, root } = await bootRegistries()
    const disposers = registerApp(ctx)
    try {
      // 页面先登记到 `ctx.apps`；把它镜像进 `ctx.pageRegistry` 是 app-host 装配层的职责
      // （`wireAppHost` 走 `listPageEntries` → `registerAppPage`）。因此本测试钉的是本插件承诺的那一半。
      // Pages land in `ctx.apps` first; mirroring them into `ctx.pageRegistry` belongs to
      // the app-host assembly (`wireAppHost` walks `listPageEntries` → `registerAppPage`).
      // So this pins the half this plugin promises.
      const registered = ctx.apps.listPageEntries(APP_ID)
      expect(registered.length).toBe(ALL_PAGES.length)
      expect(registered.map(entry => entry.page.name).sort())
        .toEqual(ALL_PAGES.map(entry => entry.meta.name ?? '').sort())
    } finally {
      for (const dispose of [...disposers].reverse()) dispose()
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('publishes the application itself, healthy rather than broken', async () => {
    const { ctx, root } = await bootRegistries()
    const disposers = registerApp(ctx)
    try {
      const record = ctx.apps.catalog().find(entry => entry.definition.id === FORUM_APP_ID)
      expect(record?.definition.name).toBe(FORUM_APP_DEFINITION.name)
      expect(record?.state).not.toBe('broken')
    } finally {
      for (const dispose of [...disposers].reverse()) dispose()
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('accounts for the design catalog exactly, gap included', () => {
    expect(ALL_PAGES.length + UNREGISTERED_EXPLICITLY.length).toBe(FORUM_PAGES.length)
  })
})

describe("application entry", () => {
  it("names an entry page that the registry actually holds", async () => {
    // 应用面板列出「论坛」却点不进去，最可能的原因是 entry 指向一个不存在的页。这条用例把入口名与已注册页面
    // 对照，使这类缺陷在单测里失败而不是只在真机上表现为「点了没反应」。
    // The app panel listing "论坛" while a click does nothing has one likely cause: the entry
    // names a page the registry does not hold. This compares the entry key against the pages
    // that really registered, so such a defect fails here instead of only on the real host as
    // "a click that does nothing".
    const { ctx, root } = await bootRegistries()
    const disposers = registerApp(ctx)
    try {
      const entryKey = FORUM_APP_DEFINITION.entry
      const pages = ctx.apps.listPageEntries(APP_ID)
      const match = pages.find(entry => entry.page.name === entryKey)
      expect(match, `entry ${String(entryKey)} must be a registered page`).toBeDefined()
    } finally {
      for (const dispose of [...disposers].reverse()) dispose()
      rmSync(root, { recursive: true, force: true })
    }
  })
})
describe("application catalogue row", () => {
  it("answers an entry url, which is what appHost.open needs to open anything", async () => {
    // `appHost.open` 先查 `catalog()` 找到 entryUrl，没有它就抛 app/entry-missing。页面注册正确但 url 为空时，
    // 应用面板会列出这个应用、点下去却打不开——与本项目刚修过的 `stage`/`open` 缺陷是同一类症状。
    // `appHost.open` looks the entryUrl up in `catalog()` and throws app/entry-missing without one.
    // A page that registers correctly but answers no url leaves the app listed and unopenable —
    // the same symptom as the `stage`/`open` defect this project just fixed.
    const { ctx, root } = await bootRegistries()
    const disposers = registerApp(ctx)
    try {
      const pages = ctx.apps.listPages(APP_ID)
      const entry = pages.find(page => page.name === FORUM_APP_DEFINITION.entry)
      expect(entry, "the entry page must resolve").toBeDefined()
      expect(entry?.url, "the entry page must carry a url").toMatch(/^\/apps\/forum\//)
    } finally {
      for (const dispose of [...disposers].reverse()) dispose()
      rmSync(root, { recursive: true, force: true })
    }
  })
})
