/**
 * 市场面工具（市场页、资产页共四件）：搜索目录、报价、购买、读取单条资产。
 *
 * 购买必须显式核对总价：模型传入 `expected_total`，报价与它不符即以
 * ECON_PRICE_STALE 拒绝且不扣款——改价后旧报价绝不静默成交。
 * The market-face tools (four, across the market and asset pages): search the
 * catalog, quote, buy and read one asset.
 *
 * A purchase must confirm the total: the model passes `expected_total`, and a
 * mismatch refuses with ECON_PRICE_STALE without charging — a changed price never
 * silently closes an old quote.
 * @module @veren/economy-app/tools-market
 */
import { defineTool } from '@deepseek-ai/dsh-tools'
import { economyError } from '@veren/economy-domain'
import { attempt, withActor } from './tool-result.ts'
import { TOOL_OUTPUT } from './tool-kit.ts'
import { bullets, formatVc, heading, kv, paragraphs, quote } from './text.ts'
import type { OrderRow, ToolPorts, ToolOutcome } from './types.ts'
import { assetText, marketText, quoteBody } from './views-market.ts'

/** 动作体：搜索目录（与市场页同一正文）/ the action: search the catalog (the market page's own text) */
async function searchMarket(ports: ToolPorts, args: { readonly kind?: string; readonly text?: string }): Promise<ToolOutcome> {
  return await attempt(async () => await marketText(ports.runtime, args))
}

/** 动作体：报价（含手续费与总价）/ the action: quote with the fee and the total */
async function quoteListing(ports: ToolPorts, listingId: string): Promise<ToolOutcome> {
  return await withActor(ports.scope, async actor => {
    const quote = await ports.runtime.economy.market.quote({ listingId, buyerController: actor.controllerId })
    return quoteBody(quote)
  })
}

/** 动作体：核对总价后购买（只扣一次，幂等键去重）/ the action: confirm the total then buy once, idempotent by key */
async function buyListing(ports: ToolPorts, args: BuyArgs): Promise<ToolOutcome> {
  return await withActor(ports.scope, async actor => {
    const quote = await ports.runtime.economy.market.quote({ listingId: args.listing_id, buyerController: actor.controllerId })
    if (quote.total !== args.expected_total) {
      throw economyError('priceStale',
        `总价已变为 ${formatVc(quote.total)}（期望 ${formatVc(args.expected_total)}），请确认新报价后再买`,
        { field: 'expected_total' })
    }
    const order = await ports.runtime.economy.market.buy({ quote, buyer: actor, idempotencyKey: args.idempotency_key })
    return orderText(order)
  })
}

/** 订单的模型可读结果 / one order's model-readable result */
function orderText(order: OrderRow): string {
  return paragraphs([
    heading('已购买 / Purchased'),
    bullets([
      kv('订单 / order', order.id),
      kv('状态 / status', order.status),
      kv('固定版本 / frozen version', order.version_id),
      kv('总价 / total', formatVc(order.total)),
      kv('交易 / transaction', order.transaction_id ?? '—'),
    ]),
    quote('付款与授权是两步：状态停在 recovery 表示已付款、正在恢复授权，恢复不会再次收费——不要重复购买。'),
  ])
}

/** buy_listing 的参数 / buy_listing's arguments */
interface BuyArgs {
  readonly listing_id: string
  readonly expected_total: number
  readonly idempotency_key: string
}

/** search_market 定义：搜索可见目录 / the search_market definition */
export function searchMarketTool(ports: ToolPorts): ReturnType<typeof defineTool> {
  return defineTool({
    name: 'search_market',
    description: '只读搜索可见目录（可按 kind=tool|skill 与 text 筛选），返回作者价、授权方式、固定版本与价格参考。'
      + 'Read-only catalog search by kind and text.',
    parameters: {
      kind: { type: 'string', enum: ['tool', 'skill'], description: '资产种类 / asset kind' },
      text: { type: 'string', description: '标题/摘要关键词 / title or summary keywords' },
    },
    output: TOOL_OUTPUT,
    execute: async args => await searchMarket(ports, args),
  })
}

/** quote_listing 定义：含费报价 / the quote_listing definition */
export function quoteListingTool(ports: ToolPorts): ReturnType<typeof defineTool> {
  return defineTool({
    name: 'quote_listing',
    description: '为一条目录报价（主体 = 页面会话的人）：返回作者价、平台手续费、总价与有效期。'
      + 'Quotes one listing for the page actor: author price, fee, total and expiry.',
    parameters: {
      listing_id: { type: 'string', description: '目录条目 id / listing id', required: true },
    },
    output: TOOL_OUTPUT,
    execute: async args => await quoteListing(ports, args.listing_id),
  })
}

/** buy_listing 定义：核对总价后购买 / the buy_listing definition */
export function buyListingTool(ports: ToolPorts): ReturnType<typeof defineTool> {
  return defineTool({
    name: 'buy_listing',
    description: '购买一条目录的固定版本：先按当前价报价，与 expected_total 不符返回 ECON_PRICE_STALE 且不扣款；'
      + '相符才扣款并授权，幂等键去重。余额不足返回 ECON_INSUFFICIENT_FUNDS。'
      + 'Buy one fixed version after confirming the total; a price change refuses without charging.',
    parameters: {
      listing_id: { type: 'string', description: '目录条目 id / listing id', required: true },
      expected_total: { type: 'integer', description: '确认过的含费总价 / the confirmed fee-inclusive total', required: true },
      idempotency_key: { type: 'string', description: '幂等键：一个键一笔订单 / idempotency key: one key, one order', required: true },
    },
    output: TOOL_OUTPUT,
    execute: async args => await buyListing(ports, args),
  })
}

/** get_asset 定义：读取单条资产（依赖、许可与总价）/ the get_asset definition */
export function getAssetTool(ports: ToolPorts): ReturnType<typeof defineTool> {
  return defineTool({
    name: 'get_asset',
    description: '读取一条可见资产的完整事实：授权方式、可用次数、固定版本、依赖与含费总价；已下架或隐藏如实说不可用。'
      + 'Read one visible asset\'s facts: license terms, uses, frozen version, dependencies and the total price.',
    parameters: {
      asset_id: { type: 'string', description: '目录条目 id / listing id', required: true },
    },
    output: TOOL_OUTPUT,
    execute: async args => await attempt(async () => await assetText(ports.runtime, args.asset_id, ports.scope.actor)),
  })
}
