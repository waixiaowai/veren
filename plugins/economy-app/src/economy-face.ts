/**
 * 服务门面的显式构造：从声明的硬 inject `ctx.economy` 取出八个能力组，织成
 * `AppRuntime` 作为纯参数下发给页面与工具（不在任何地方探测 ctx）。
 *
 * `ctx.economy` 是已声明依赖：本插件缺它不激活；因此这里没有"缺席即降级"的
 * 运行期探测。
 *
 * Explicit construction of the service face: the eight capability groups are
 * taken from the declared hard inject `ctx.economy` and woven into `AppRuntime`,
 * which is passed down to pages and tools as a pure parameter (ctx is probed
 * nowhere).
 *
 * `ctx.economy` is a declared dependency: this plugin stays inactive without it,
 * so there is no "absent means degrade" runtime probe here.
 * @module @veren/economy-app/economy-face
 */
import type { Context } from '@deepseek-ai/cordis'
// 仅类型导入：拉入 `ctx.economy` / `ctx.apps` / `ctx.pageRegistry` 的声明合并
// Type-only: pulls the declaration merges of ctx.economy / ctx.apps / ctx.pageRegistry
import type {} from '@veren/economy'
import type {} from '@veren/app-registry'
import type {} from '@veren/page-registry'
import type { EconomyService } from '@veren/economy'
import type { AppRuntime, EconomyFace } from './types.ts'

/** 首屏读取上限的缺省值 / the default first-screen read cap */
const DEFAULT_READ_LIMIT = 50

/**
 * 把服务实例收窄成本应用用到的八个能力组（显式逐组取，不整体持有服务）。
 * Narrow the service instance to the eight capability groups this app uses
 * (taken explicitly, group by group; the service is never held whole).
 * @param economy - the economy service.
 * @returns the narrow face.
 */
export function economyFaceOf(economy: EconomyService): EconomyFace {
  return {
    ledger: economy.ledger,
    quests: economy.quests,
    market: economy.market,
    rights: economy.rights,
    crafts: economy.crafts,
    patron: economy.patron,
    policy: economy.policy,
    social: economy.social,
  }
}

/** 规范化读取上限：非正整数回落到缺省 / normalize the read cap: a non-positive integer falls back to the default */
function readLimitOf(value: number): number {
  return Number.isSafeInteger(value) && value > 0 ? value : DEFAULT_READ_LIMIT
}

/**
 * 构造页面与工具共享的运行时（纯参数，无 ctx 探测）。
 * Build the runtime shared by pages and tools (pure parameters, no ctx probe).
 * @param ctx - the plugin context (declared injects are present).
 * @param readLimit - the configured first-screen read cap.
 * @returns the runtime.
 */
export function createRuntime(ctx: Context, readLimit: number): AppRuntime {
  return {
    economy: economyFaceOf(ctx.economy),
    readLimit: readLimitOf(readLimit),
    openUrl: async url => await ctx.pageRegistry.openUrl(url),
    bindSession: async input => {
      await ctx.economy.patron.bindSession(input)
    },
    now: () => Date.now(),
  }
}
