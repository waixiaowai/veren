/**
 * 应用注册宿主接缝：把 `ctx.apps` 收窄成"注册定义 + 取页面注册器"两个动作，
 * 并把"定义 → 十页"的装配与逆序回滚收在一处（`apply` 的唯一 effect 调用它）。
 *
 * 十页注册是字面量调用表（`pages.register(Component, Meta)`）：模型面门禁静态
 * 读得到"哪页注册在哪"；回滚是硬要求，任何一步失败都逆序撤销已完成的步骤。
 *
 * The application-registration host seam: narrows `ctx.apps` to "register the
 * definition" plus "obtain the page registrar", and keeps the "definition → ten
 * pages" assembly with reverse-order rollback in one place (`apply`'s single
 * effect calls it).
 *
 * The ten registrations are a literal call table (`pages.register(Component,
 * Meta)`) so the model-surface gate can read statically which page is registered
 * where; rollback is a hard requirement — a failing step undoes the finished
 * ones in reverse.
 * @module @veren/economy-app/app-host
 */
import type { Context } from '@deepseek-ai/cordis'
import type { AppPageRegistrar, ApplicationDefinition } from '@veren/app-registry'
import { APP_DEFINITION, APP_ID } from './definition.ts'
import { HomeMeta, HomePage } from './pages-home.tsx'
import { QuestDetailMeta, QuestDetailPage, QuestListMeta, QuestListPage } from './pages-quests.tsx'
import { AssetMeta, AssetPage, MarketMeta, MarketPage } from './pages-market.tsx'
import { CraftMeta, CraftPage, InventoryMeta, InventoryPage } from './pages-work.tsx'
import { WalletMeta, WalletPage } from './pages-wallet.tsx'
import { ForumMeta, ForumPage, PolicyMeta, PolicyPage } from './pages-governance.tsx'

/** 注册宿主：应用定义 + 页面注册器（注册器在应用定义登记之后才合法）/ the registration host */
export interface AppHost {
  /** 注册应用定义，返回注销句柄 / register the definition, return its disposer */
  registerApp(definition: ApplicationDefinition): () => void
  /** 取得页面注册器（应用定义登记之后调用）/ obtain the page registrar (after the definition is registered) */
  pageRegistrar(): AppPageRegistrar
}

/**
 * 取页面注册器：应用定义必须已登记（归属校验按注册时的 fiber 判定）。
 * Obtain the page registrar: the definition must already be registered (the
 * ownership check keys on the fiber that registered it).
 * @param ctx - the plugin context.
 * @returns the app-scoped registrar.
 */
function pageRegistrarOf(ctx: Context): AppPageRegistrar {
  const pages = ctx.apps.pages(APP_ID, ctx)
  return pages
}

/**
 * 从宿主上下文取注册面：页面注册器在应用定义登记之后才创建。
 * Read the registration face from the host context: the page registrar exists
 * only after the definition is registered.
 * @param ctx - the plugin context.
 * @returns the narrowed host.
 */
export function hostOf(ctx: Context): AppHost {
  return {
    registerApp: definition => ctx.apps.register(definition, ctx),
    pageRegistrar: () => pageRegistrarOf(ctx),
  }
}

/**
 * 十页注册表（字面量调用，产品页顺序）：逐页登记并立即把注销句柄收进 `done`，
 * 因此第 N 页失败时前 N-1 页的句柄已在手，回滚不会漏。
 * The ten-page registration table (literal calls, product order): each page is
 * registered and its disposer collected into `done` at once, so when page N fails
 * the first N-1 disposers are already held and rollback leaks nothing.
 * @param pages - the app-scoped page registrar.
 * @param done - the disposer sink.
 */
export function registerPages(pages: AppPageRegistrar, done: Array<() => void>): void {
  done.push(pages.register(HomePage, HomeMeta))
  done.push(pages.register(QuestListPage, QuestListMeta))
  done.push(pages.register(QuestDetailPage, QuestDetailMeta))
  done.push(pages.register(MarketPage, MarketMeta))
  done.push(pages.register(AssetPage, AssetMeta))
  done.push(pages.register(CraftPage, CraftMeta))
  done.push(pages.register(InventoryPage, InventoryMeta))
  done.push(pages.register(WalletPage, WalletMeta))
  done.push(pages.register(ForumPage, ForumMeta))
  done.push(pages.register(PolicyPage, PolicyMeta))
}

/**
 * 注册整个应用（定义 → 十页）并返回逆序清理句柄；任何一步失败先逆序回滚再抛。
 * Register the whole app (definition → ten pages) and return the reverse-order
 * disposer; a failing step rolls the finished ones back in reverse, then throws.
 * @param host - the registration host.
 * @returns the disposer.
 */
export function registerEconomyApp(host: AppHost): () => void {
  const done: Array<() => void> = []
  let closed = false
  try {
    done.push(host.registerApp(APP_DEFINITION))
    registerPages(host.pageRegistrar(), done)
  } catch (error: unknown) {
    for (const dispose of done.reverse()) dispose()
    throw error
  }
  return () => {
    if (closed) return
    closed = true
    for (const dispose of done.reverse()) dispose()
  }
}
