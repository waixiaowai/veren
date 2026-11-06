/**
 * 市场面的模型可读正文：市场目录（P-MARKET）与单条资产（P-ASSET）。
 *
 * 验收要求（AC-09）：总价与权利必须可见——报价带出手续费与总价，授权方式、
 * 次数与固定版本逐条写清；无成交参考时如实写"无样本"，不伪造成交。
 * The model-readable bodies of the market face: the catalog (P-MARKET) and one
 * asset (P-ASSET).
 *
 * Acceptance (AC-09): the total price and the rights must be visible — a quote
 * reports the fee and the total, while license mode, uses and the frozen version
 * are stated per row; with no trades the price reference honestly says "no
 * sample" instead of inventing a trade.
 * @module @veren/economy-app/views-market
 */
import type { Actor } from '@veren/economy'
import { failed, readOr } from './read.ts'
import type { ReadResult } from './read.ts'
import { textParam } from './runtime.ts'
import {
  bullets, failureText, filteredEmpty, formatTime, formatVc, heading, kv, noData, paragraphs, quote, statusOf,
  unavailable,
} from './text.ts'
import type { AppRuntime, ListingRow, PriceReferenceRow, QuoteRow } from './types.ts'

/** 资产种类筛选 / the asset-kind filter */
const KINDS: readonly string[] = ['tool', 'skill']

/** 参考价的一句话（无样本与读取失败分开说）/ the price reference in one phrase (no sample vs failed read) */
function referencePhrase(reference: ReadResult<PriceReferenceRow> | undefined): string {
  if (reference === undefined) return '参考价未取 / no reference read'
  if (failed(reference)) return '参考价读取失败 / price reference failed'
  if (reference.value.samples === 0) return '无成交参考 / no trade reference'
  return `参考中位价 ${formatVc(reference.value.median ?? 0)}（${String(reference.value.samples)} 笔无关成交）`
}

/** 目录行（作者价、授权方式与固定版本在一行里）/ one catalog row (author price, license terms and frozen version) */
function listingLine(listing: ListingRow, reference: ReadResult<PriceReferenceRow> | undefined): string {
  const terms = listing.license_mode === 'uses'
    ? `次数授权 / uses × ${String(listing.license_uses ?? 0)}`
    : statusOf(listing.license_mode)
  return `**${listing.id}** ${listing.title} · ${statusOf(listing.kind)} · 作者价 ${formatVc(listing.price)}`
    + ` · ${terms} · 版本 ${listing.current_version_id ?? '—'} · ${referencePhrase(reference)}`
}

/** 价格参考读取（失败降级为一行说明，不影响目录主事实）/ the price-reference read (a failure degrades to one note) */
async function referenceOf(runtime: AppRuntime, listing: ListingRow): Promise<ReadResult<PriceReferenceRow>> {
  return await readOr(() => runtime.economy.market.priceReference({ listingId: listing.id }))
}

/** 目录分区（每条带参考价；筛选无结果与空目录分开）/ the catalog section */
async function catalogSection(runtime: AppRuntime, kind: string | undefined, text: string | undefined): Promise<string> {
  const result = await readOr(() => runtime.economy.market.search({
    ...(kind === undefined ? {} : { kind: kind as 'tool' | 'skill' }),
    ...(text === undefined ? {} : { text }),
  }))
  if (failed(result)) return failureText('市场目录 / market catalog', result.error)
  const listings = result.value.slice(0, runtime.readLimit)
  if (listings.length === 0) {
    return kind === undefined && text === undefined
      ? noData('目录为空——还没有道具或技能上架；先在生产页用 create_craft 创建作品。')
      : filteredEmpty(`kind=${kind ?? 'all'} text=${text ?? '(none)'}`)
  }
  const references = await Promise.all(listings.map(listing => referenceOf(runtime, listing)))
  return paragraphs([heading('目录 / Catalog'), bullets(listings.map((listing, index) => listingLine(listing, references[index])))])
}

/**
 * 市场正文（P-MARKET）：每个条目带作者价、授权方式与参考价；列表价不含手续费，
 * 含费总价由 quote_listing 给出。
 * The market body: every row carries author price, license terms and the price
 * reference; the list price excludes the platform fee, and quote_listing reports
 * the fee-inclusive total.
 * @param runtime - the page runtime.
 * @param params - the page params (query carries kind/text filters).
 * @returns the Markdown body.
 */
export async function marketText(runtime: AppRuntime, params: Readonly<Record<string, unknown>>): Promise<string> {
  const kind = textParam(params, 'kind')
  if (kind !== undefined && !KINDS.includes(kind)) {
    return `**筛选无效 / invalid filter**：kind=${kind} 不是 tool 或 skill；清除后重试。`
  }
  const catalog = await catalogSection(runtime, kind, textParam(params, 'text'))
  return paragraphs([
    heading('市场 / Market', 1),
    quote('购买固定版本：列表价是作者报价，不含平台手续费；总价与权利以 quote_listing / get_asset 的返回为准。'),
    catalog,
  ])
}

/** 找一条可见目录（服务面没有按 id 直读，搜索后按 id 命中是唯一的读法）/ find one visible listing by id */
async function findListing(runtime: AppRuntime, listingId: string): Promise<ReadResult<ListingRow | undefined>> {
  return await readOr(async () => {
    const listings = await runtime.economy.market.search({})
    return listings.find(listing => listing.id === listingId)
  })
}

/** 报价正文（AC-09：手续费与总价分开写，关联交易明示）/ the quote body (fee and total apart, related trades stated) */
export function quoteBody(value: QuoteRow): string {
  return paragraphs([
    heading('报价 / Quote'),
    bullets([
      kv('作者价 / price', formatVc(value.price)),
      kv('平台手续费 / fee', formatVc(value.fee)),
      kv('总价 / total', formatVc(value.total)),
      kv('报价有效期 / expires', formatTime(value.expiresAt)),
      kv('关联交易 / related', value.related ? '是——关联成交不进入价格参考 / yes (excluded from price reference)' : '否 / no'),
    ]),
  ])
}

/** 报价分区（AC-09：手续费与总价分开写，关联交易明示）/ the quote section */
async function quoteSection(runtime: AppRuntime, listingId: string, actor: Actor): Promise<string> {
  const quote = await readOr(() => runtime.economy.market.quote({
    listingId, buyerController: actor.controllerId,
  }))
  if (failed(quote)) return failureText('报价 / quote', quote.error)
  return quoteBody(quote.value)
}

/** 权利分区（AC-09：授权方式、次数与依赖清晰）/ the rights section (AC-09: license terms, uses, dependencies) */
function rightsSection(listing: ListingRow): string {
  const uses = listing.license_mode === 'uses' ? String(listing.license_uses ?? 0) : '—'
  return paragraphs([
    heading('权利 / Rights'),
    bullets([
      kv('授权方式 / license', statusOf(listing.license_mode)),
      kv('可用次数 / uses', uses),
      kv('固定版本 / frozen version', listing.current_version_id ?? '—'),
      kv('依赖 / dependencies', listing.dependencies.length > 0 ? listing.dependencies.join('、') : '无 / none'),
      kv('作者 / author', `${listing.author_id}（控制主体 ${listing.author_controller}）`),
      kv('状态 / status', statusOf(listing.status)),
      kv('上架时间 / created', formatTime(listing.create_time)),
    ]),
  ])
}

/** 参考价分区（无样本如实写）/ the price-reference section (no sample stated honestly) */
function referenceSection(result: ReadResult<PriceReferenceRow>): string {
  if (failed(result)) return failureText('价格参考 / price reference', result.error)
  const reference = result.value
  return paragraphs([
    heading('价格参考 / Price reference'),
    bullets([
      kv('中位价 / median', reference.median === null ? '无样本 / no sample' : formatVc(reference.median)),
      kv('无关成交样本 / unrelated samples', String(reference.samples)),
      kv('被排除的关联成交 / related excluded', String(reference.relatedExcluded)),
    ]),
  ])
}

/**
 * 资产正文（P-ASSET）：依赖、许可与含费总价；主体缺失时报价区如实不可用。
 * The asset body: dependencies, license and the fee-inclusive total; with no
 * actor the quote section is honestly unavailable.
 * @param runtime - the page runtime.
 * @param assetId - the listing id from the page params.
 * @param actor - the actor this page session supplied, if any.
 * @returns the Markdown body.
 */
export async function assetText(runtime: AppRuntime, assetId: string, actor: Actor | undefined): Promise<string> {
  if (assetId.length === 0) return unavailable('资产详情 / asset', 'URL 缺少 assetId 参数')
  const found = await findListing(runtime, assetId)
  if (failed(found)) return failureText(`资产 ${assetId} / asset ${assetId}`, found.error)
  if (found.value === undefined) {
    return unavailable('资产详情 / asset', `${assetId} 不在可见目录里（可能已下架或已隐藏）——不要凭空购买`)
  }
  const listing = found.value
  const [reference, quotation] = await Promise.all([
    referenceOf(runtime, listing),
    actor === undefined
      ? Promise.resolve<string>(unavailable('报价 / quote', '本页 URL 未提供 personId/controllerId，无法报价'))
      : quoteSection(runtime, listing.id, actor),
  ])
  return paragraphs([
    heading(`${listing.title}（${listing.id}）`, 1),
    quote('确认购买前先核对总价与权利：下单只扣一次，改价后旧报价会以 ECON_PRICE_STALE 拒绝。'),
    rightsSection(listing),
    referenceSection(reference),
    quotation,
  ])
}
