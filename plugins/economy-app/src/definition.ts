/**
 * 应用身份与页面清单：id、工具前缀、十页 URL 模式、目录定义。
 *
 * URL 一律落在应用命名空间 `/apps/economy/...`（app-registry 的注册期校验）；
 * entry 是应用内页面键（'home'），不是 URL。
 *
 * The application's identity and page inventory: id, tool prefix, the ten page
 * URL patterns and the catalog definition.
 *
 * Every URL lives under the app namespace `/apps/economy/...` (validated at
 * registration by app-registry); `entry` is an app-internal page key ('home'),
 * never a URL.
 * @module @veren/economy-app/definition
 */
import type { AppCapability, AppId, ApplicationDefinition, PageKey } from '@veren/app-registry'

/** 应用 id（唯一权威：页面 URL、工具前缀、存储域都从这里推导） / the app id (single authority) */
export const APP_ID = 'economy' as AppId

/** 工具名前缀：全名 = `<前缀>__<本地名>` / the tool-name prefix: full name = `<prefix>__<local>` */
export const APP_TOOL_PREFIX = 'economy'

/** 应用内 URL 前缀 / the app-scoped URL prefix */
export const URL_PREFIX = '/apps/economy'

// 每页 URL 用独立字符串常量：页面 meta 里的 `url:` 直接引用常量，模型面门禁
// 静态求值可读（对象属性访问它读不到，字面量常量跟随得到）。
// Each page URL is its own string constant: the meta's `url:` references the
// constant, which the model-surface gate can statically evaluate (it cannot read
// object property access, but const following works).

/** P-HOME：经济首页（待办、告警与入口）/ the economy home (todos, alerts, entrances) */
export const HOME_URL = '/apps/economy/'
/** P-QUEST：任务列表（奖励/成本/验收对比）/ the quest list */
export const QUESTS_URL = '/apps/economy/quests/'
/** P-QUEST-DETAIL：单条任务详情 / one quest's detail */
export const QUEST_DETAIL_URL = '/apps/economy/quests/:questId'
/** P-MARKET：道具与技能目录 / the tool and skill market */
export const MARKET_URL = '/apps/economy/market/'
/** P-ASSET：单条资产详情（总价与权利）/ one asset's detail (total price and rights) */
export const ASSET_URL = '/apps/economy/assets/:assetId'
/** P-CRAFT：道具开发与技能开发 / tool and skill production */
export const CRAFT_URL = '/apps/economy/craft/'
/** P-INVENTORY：授权、剩余次数与装配结果 / licenses, remaining uses and mounts */
export const INVENTORY_URL = '/apps/economy/inventory/'
/** P-WALLET：流水、token 成本、拨款与额度 / flows, token cost, funding and allowances */
export const WALLET_URL = '/apps/economy/wallet/'
/** P-FORUM：围绕经济对象的讨论与确认请求 / discussions and confirmation requests */
export const FORUM_URL = '/apps/economy/discussions/'
/** P-POLICY：运营参数、风险与聚合健康 / parameters, risk and aggregate health */
export const POLICY_URL = '/apps/economy/policy/'

/** 十个页面的 URL 模式（产品页 P-HOME … P-POLICY）/ the ten page URL patterns (P-HOME … P-POLICY) */
export const PAGE_URLS = {
  home: HOME_URL,
  quests: QUESTS_URL,
  quest: QUEST_DETAIL_URL,
  market: MARKET_URL,
  asset: ASSET_URL,
  craft: CRAFT_URL,
  inventory: INVENTORY_URL,
  wallet: WALLET_URL,
  forum: FORUM_URL,
  policy: POLICY_URL,
} as const

/** 应用内页面名（= 页面注册键）/ an app-internal page name (= the registration key) */
export type PageName = keyof typeof PAGE_URLS

/** 应用定义：目录身份与模型说明（entry 是页面键，不是 URL） / the app definition */
export const APP_DEFINITION: ApplicationDefinition = {
  id: APP_ID,
  name: '经济 / Economy',
  description: '带托管奖励的任务、道具与技能市场、生活职业生产、用户预算与模型 token 计量，全部记在一本账上',
  entry: 'home' as PageKey,
  instructions: '经济应用负责代币流通的六个面：任务（发布/接取/交付/验收）、市场（固定版本的报价与购买）、'
    + '生产（草稿→付审核费→测试→审核）、权利（授权与剩余次数）、钱包（VC 与 token 两类额度分开）以及治理（参数与协商）。'
    + '页面正文是打开时刻的静态框，真正的数据随后以一条消息送达；四态如实区分：ready（有数据）、no data（尚无数据）、'
    + 'filter matched nothing（筛选无结果）、unavailable（本区暂不可用，如未提供主体或提供方未报告用量），'
    + '读取失败会把失败原因作为文本返回。'
    + '所有动作通过本页挂载的 economy__* 工具完成；行为主体（personId/controllerId）由页面 URL 的查询串提供，'
    + '它不是工具参数——模型无法替别人动钱。'
    + 'The economy app covers six faces of token circulation: quests, market, production, rights, wallet and governance. '
    + 'The page body is the open-time static frame; the real data follows as a message, stating ready / no data / '
    + 'filter matched nothing / unavailable honestly, and a failed read returns its reason as text. Every action goes '
    + 'through the economy__* tools mounted on the page; the acting person comes from the URL query, never from a tool '
    + 'argument, so a model cannot move money on someone else\'s behalf.',
  toolPrefix: APP_TOOL_PREFIX,
  requires: ['economy:spend' as AppCapability],
}
