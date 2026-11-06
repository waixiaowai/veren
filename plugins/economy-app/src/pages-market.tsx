/** @jsxRuntime automatic @jsxImportSource @veren/prompt-core */
/**
 * 市场面的两页：目录（P-MARKET，发现道具与技能、比较版本与总价）与资产详情
 * （P-ASSET，依赖、许可与确认购买）。
 * The market face's two pages: the catalog (P-MARKET) and the asset detail
 * (P-ASSET: dependencies, license and the confirmed purchase).
 * @module @veren/economy-app/pages-market
 */
import type { ComponentPageMeta, PageFC, PageParams } from '@veren/prompt-page'
import { ASSET_URL, MARKET_URL } from './definition.ts'
import { PageFrame } from './page-frame.tsx'
import { requireRuntime, scheduleFirstScreen, scopeOf } from './runtime.ts'
import { ASSET_TOOLS, MARKET_TOOLS, toolOf } from './tools.ts'
import type { ToolPorts } from './types.ts'
import { assetText, marketText } from './views-market.ts'

/** 市场目录组件体（一次性渲染）/ the market catalog body */
export const MarketPage: PageFC = (props, agent) => {
  const runtime = requireRuntime()
  const scope = scopeOf(props)
  const ports: ToolPorts = { runtime, scope }
  for (const local of MARKET_TOOLS) agent.ctx.tools.register(toolOf(local, ports))
  scheduleFirstScreen(agent, 'economy:market:first-screen', scope, async () => await marketText(runtime, props))
  return (
    <PageFrame
      title="市场 / Market"
      summary="发现道具与技能：比较固定版本、授权方式与总价；列表价是作者报价，含平台手续费的总价用 quote_listing 取。"
      tools={MARKET_TOOLS}
      notes={[
        'quote_listing 给出作者价、手续费、总价与有效期（报价 5 分钟内有效）',
        'buy_listing 要传 expected_total：与当前报价不符返回 ECON_PRICE_STALE 且不扣款，确认新价后再买',
        'URL 的 ?kind=tool|skill 与 ?text= 是筛选；无成交参考时如实写"无样本"',
      ]}
      actor={scope.actor}
      requiresActor={false}
    />
  )
}

/** 市场目录契约面 / the market catalog's contract face */
export const MarketMeta: ComponentPageMeta = {
  name: 'market',
  url: MARKET_URL,
  description: '市场目录：搜索道具与技能，查看作者价、授权方式、固定版本与价格参考',
  writes: true,
  instructions: '这是市场目录页。首屏以一条消息送达：每条可见资产带 id、标题、种类、作者价、授权方式（永久/次数）、'
    + '固定版本与价格参考（无成交样本就写无样本）。'
    + '搜索用 economy__search_market（kind=tool|skill 与 text 可选）；报价用 economy__quote_listing（返回作者价、手续费、总价、有效期）；'
    + '购买用 economy__buy_listing（listing_id + expected_total + idempotency_key）：先报价核对总价再买，'
    + '总价变化返回 ECON_PRICE_STALE 且不扣款；余额不足 ECON_INSUFFICIENT_FUNDS。'
    + '买前把总价与权利（授权方式/次数/固定版本）说清给用户；付款与授权分两步，订单状态 recovery 表示已付款正在恢复授权。'
    + '写主体来自 URL 查询串 personId/controllerId，缺主体时写工具以 ECON_FORBIDDEN 拒绝。'
    + '四态：ready 数据行；no data 目录为空（给生产入口）；filter matched nothing 筛选无结果；unavailable / failed 给原因。',
  instanceTitle: () => '市场',
}

/** 资产详情页的路径参数 / the asset detail page's path params */
type AssetDetailProps = PageParams & { readonly assetId: string }

/** 资产详情组件体（一次性渲染）/ the asset detail body */
export const AssetPage: PageFC<AssetDetailProps> = (props, agent) => {
  const runtime = requireRuntime()
  const scope = scopeOf(props)
  const ports: ToolPorts = { runtime, scope }
  for (const local of ASSET_TOOLS) agent.ctx.tools.register(toolOf(local, ports))
  scheduleFirstScreen(agent, 'economy:asset:first-screen', scope, async () => await assetText(runtime, props.assetId, scope.actor))
  return (
    <PageFrame
      title={`资产 ${props.assetId} / Asset ${props.assetId}`}
      summary="本页只处理 URL 里这一条资产：核对依赖、许可与含费总价后再确认购买。"
      tools={ASSET_TOOLS}
      notes={[
        'get_asset 读取完整事实：授权方式、次数、固定版本、依赖与含费总价',
        'quote_listing 取最新报价；buy_listing 用 expected_total 确认后才扣款',
        '关联交易（买卖双方同控制主体）不进入价格参考，报价会明确标注',
      ]}
      actor={scope.actor}
      requiresActor={false}
    />
  )
}

/** 资产详情契约面 / the asset detail's contract face */
export const AssetMeta: ComponentPageMeta<AssetDetailProps> = {
  name: 'asset',
  url: ASSET_URL,
  description: '资产详情：依赖、许可、固定版本与含费总价，确认后购买',
  writes: true,
  instructions: '这是资产详情页，只处理 params.assetId 指定的这一条资产。'
    + '首屏以一条消息送达：依赖、授权方式与次数、固定版本、作者、状态、价格参考（无样本如实说）与含费总价；'
    + '没有主体时报价区如实显示 unavailable——不要编造价格。'
    + '读完整事实用 economy__get_asset；取报价用 economy__quote_listing；购买用 economy__buy_listing'
    + '（listing_id + expected_total + idempotency_key），总价不符返回 ECON_PRICE_STALE 且不扣款。'
    + '购买前把总价与权利讲清；固定版本不可替换，修订是新版本。'
    + '四态：ready 数据行；unavailable 资产不在可见目录（已下架/隐藏）或主体缺失；failed 读取失败给原因。',
  instanceTitle: params => `资产 #${params.assetId}`,
}
