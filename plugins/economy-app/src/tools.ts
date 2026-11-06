/**
 * 工具矩阵与装配：28 个本地名（应用内唯一、≤24 字符）→ 构建器，十页各取所需
 * 的矩阵行；全名 `<前缀>__<本地名>` 只在装配时拼。
 *
 * 工具按页构建（不是全局预建）：行为主体随页面会话进工具定义，使"替谁动钱"在
 * 构造上无法伪造——这不是参数，模型改不了。页面体用字面量表逐项登记（模型面
 * 门禁静态可读），登记动作即 `agent.ctx.tools.register(toolOf(local, ports))`。
 * The tool matrix and assembly: 28 local names (app-unique, ≤24 chars) mapped to
 * builders, and each of the ten pages takes its own matrix row; the full name
 * `<prefix>__<local>` is composed only at assembly.
 *
 * Tools are built per page, not globally: the acting person rides into the tool
 * definition from the page session, so "whose money moves" cannot be forged — it
 * is not a parameter and a model cannot change it. Bodies register their row from
 * a literal table (statically readable by the model-surface gate) as
 * `agent.ctx.tools.register(toolOf(local, ports))`.
 * @module @veren/economy-app/tools
 */
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import type { PageName } from './definition.ts'
import { externalName } from './runtime.ts'
import type { PageAgent } from './runtime.ts'
import type { ToolBuilder } from './tool-kit.ts'
import type { ToolPorts } from './types.ts'
import {
  cancelPageQuestTool, claimPageQuestTool, getPageQuestTool, listQuestsTool, openQuestTool, publishQuestTool,
  settlePageQuestTool, submitDeliveryTool,
} from './tools-quests.ts'
import { buyListingTool, getAssetTool, quoteListingTool, searchMarketTool } from './tools-market.ts'
import {
  advanceCraftTool, consumeLicenseTool, createCraftTool, fundCraftTool, listCraftsTool, listLicensesTool, reviewCraftTool,
} from './tools-work.ts'
import { fundPersonTool, getBudgetTool, recordUsageTool, setAllowanceTool } from './tools-wallet.ts'
import {
  applyProposalTool, decideProposalTool, getHealthTool, getParametersTool, proposeChangeTool,
} from './tools-governance.ts'

/** 全部工具构建器（键 = 本地名；应用内唯一由此结构保证）/ every tool builder (key = local name) */
const TOOL_BUILDERS = {
  list_quests: listQuestsTool,
  publish_quest: publishQuestTool,
  open_quest: openQuestTool,
  get_page_quest: getPageQuestTool,
  claim_page_quest: claimPageQuestTool,
  submit_delivery: submitDeliveryTool,
  settle_page_quest: settlePageQuestTool,
  cancel_page_quest: cancelPageQuestTool,
  search_market: searchMarketTool,
  quote_listing: quoteListingTool,
  buy_listing: buyListingTool,
  get_asset: getAssetTool,
  create_craft: createCraftTool,
  fund_craft: fundCraftTool,
  advance_craft: advanceCraftTool,
  review_craft: reviewCraftTool,
  list_crafts: listCraftsTool,
  list_licenses: listLicensesTool,
  consume_license: consumeLicenseTool,
  get_budget: getBudgetTool,
  set_allowance: setAllowanceTool,
  fund_person: fundPersonTool,
  record_usage: recordUsageTool,
  propose_change: proposeChangeTool,
  decide_proposal: decideProposalTool,
  apply_proposal: applyProposalTool,
  get_health: getHealthTool,
  get_parameters: getParametersTool,
} satisfies Readonly<Record<string, ToolBuilder>>

/** 本地工具名 / a local tool name */
export type LocalToolName = keyof typeof TOOL_BUILDERS

/** 全部本地工具名（唯一性由对象键结构保证）/ every local tool name (uniqueness is structural) */
export const LOCAL_TOOL_NAMES: readonly LocalToolName[] = Object.keys(TOOL_BUILDERS) as LocalToolName[]

// ---- 每页的字面量工具表（页面体逐项登记；门禁静态可读）----
// ---- the literal per-page tool tables (bodies register each item; statically readable)

/** 首页工具 / the home page's tools */
export const HOME_TOOLS: readonly LocalToolName[] = ['list_quests', 'get_health', 'get_budget']
/** 任务列表工具 / the quest list's tools */
export const QUEST_LIST_TOOLS: readonly LocalToolName[] = ['list_quests', 'publish_quest', 'open_quest']
/** 任务详情工具 / the quest detail's tools */
export const QUEST_DETAIL_TOOLS: readonly LocalToolName[] = [
  'get_page_quest', 'claim_page_quest', 'submit_delivery', 'settle_page_quest', 'cancel_page_quest', 'propose_change',
]
/** 市场工具 / the market's tools */
export const MARKET_TOOLS: readonly LocalToolName[] = ['search_market', 'quote_listing', 'buy_listing']
/** 资产详情工具 / the asset detail's tools */
export const ASSET_TOOLS: readonly LocalToolName[] = ['get_asset', 'quote_listing', 'buy_listing']
/** 生产工具 / the production page's tools */
export const CRAFT_TOOLS: readonly LocalToolName[] = ['create_craft', 'fund_craft', 'advance_craft', 'review_craft', 'list_crafts']
/** 库存工具 / the inventory page's tools */
export const INVENTORY_TOOLS: readonly LocalToolName[] = ['list_licenses', 'consume_license', 'list_crafts', 'get_budget']
/** 钱包工具 / the wallet page's tools */
export const WALLET_TOOLS: readonly LocalToolName[] = ['get_budget', 'set_allowance', 'fund_person', 'record_usage']
/** 讨论工具 / the discussion page's tools */
export const FORUM_TOOLS: readonly LocalToolName[] = ['propose_change', 'decide_proposal', 'apply_proposal']
/** 政策工具 / the policy page's tools */
export const POLICY_TOOLS: readonly LocalToolName[] = ['get_health', 'get_parameters']

/** 每页挂载的工具矩阵 / the per-page tool matrix */
export const PAGE_TOOL_MATRIX: Readonly<Record<PageName, readonly LocalToolName[]>> = {
  home: HOME_TOOLS,
  quests: QUEST_LIST_TOOLS,
  quest: QUEST_DETAIL_TOOLS,
  market: MARKET_TOOLS,
  asset: ASSET_TOOLS,
  craft: CRAFT_TOOLS,
  inventory: INVENTORY_TOOLS,
  wallet: WALLET_TOOLS,
  forum: FORUM_TOOLS,
  policy: POLICY_TOOLS,
}

/**
 * 构建一个全名工具：主体随端口进入定义，全名在此拼。
 * Build one full-named tool: the actor enters the definition with the ports, and
 * the full name is composed here.
 */
export function toolOf(local: LocalToolName, ports: ToolPorts): ToolDefinition {
  return { ...TOOL_BUILDERS[local](ports), name: externalName(local) }
}

/** 构建一页的工具集 / build one page's toolset */
export function createToolsForPage(locals: readonly LocalToolName[], ports: ToolPorts): ToolDefinition[] {
  return locals.map(local => toolOf(local, ports))
}

/** 页面体登记本页工具（随 agent fiber 生灭）/ the body registers this page's tools (living with the agent fiber) */
export function registerPageTools(agent: PageAgent, locals: readonly LocalToolName[], ports: ToolPorts): void {
  for (const tool of createToolsForPage(locals, ports)) agent.ctx.tools.register(tool)
}
