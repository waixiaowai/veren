/**
 * 模型可读文本的公共词汇：Markdown 小工具、VC/token 格式与四态文案。
 *
 * 金额永远带单位（VC 不做本地化，token 用 `1,250 tokens` 的形态）；四态各自有
 * 固定措辞：ready 由数据行表达，no data / filter matched nothing / unavailable /
 * failed 各给一句不会互相冒充的话。
 *
 * The shared vocabulary of the model-readable text: Markdown helpers, VC/token
 * formatting and the four-state wording.
 *
 * Amounts always carry a unit (VC is never localized; tokens read as
 * `1,250 tokens`). Each state has fixed wording: ready is carried by the data
 * rows, while no data / filter matched nothing / unavailable / failed each get a
 * sentence none of the others can impersonate.
 * @module @veren/economy-app/text
 */
import { EconomyError } from '@veren/economy-domain'

/** 状态词的中英对照（闭集后缀仍如实回显原词）/ bilingual status labels (an unknown word echoes back honestly) */
const STATUS_LABELS: Readonly<Record<string, string>> = {
  draft: '草稿 / draft',
  funded: '已资助 / funded',
  open: '公开 / open',
  claimed: '已接取 / claimed',
  submitted: '已交付 / submitted',
  settled: '已结算 / settled',
  disputed: '争议中 / disputed',
  refunded: '已退款 / refunded',
  testing: '测试中 / testing',
  review: '审核中 / review',
  published: '已发布 / published',
  rejected: '已拒审 / rejected',
  quoted: '已报价 / quoted',
  paid: '已付款 / paid',
  recovery: '恢复中 / recovery',
  granted: '已授权 / granted',
  active: '有效 / active',
  exhausted: '已用完 / exhausted',
  revoked: '已撤销 / revoked',
  visible: '可见 / visible',
  delisted: '已下架 / delisted',
  tool: '道具 / tool',
  skill: '技能 / skill',
  pending: '待批准 / pending',
  approved: '已批准 / approved',
  permanent: '永久 / permanent',
  uses: '次数 / uses',
}

/** 一级/二级/三级标题 / a level-1/2/3 heading */
export function heading(text: string, level: 1 | 2 | 3 = 2): string {
  return `${'#'.repeat(level)} ${text}`
}

/** 无序列表（空数组 = 空串，调用方自己给空态文案）/ an unordered list (empty = '', callers state their own empty case) */
export function bullets(rows: readonly string[]): string {
  return rows.map(row => `- ${row}`).join('\n')
}

/** 一条"标签：值"行 / one "label: value" row */
export function kv(label: string, value: string): string {
  return `- **${label}**：${value}`
}

/** 引用块 / a blockquote */
export function quote(text: string): string {
  return `> ${text}`
}

/** 段落拼段（空段丢弃，段落间空行）/ join paragraphs (empty ones dropped, blank line between) */
export function paragraphs(parts: readonly string[]): string {
  return parts.filter(part => part.trim().length > 0).join('\n\n')
}

/** VC 金额 / a VC amount */
export function formatVc(amount: number): string {
  return `${amount.toLocaleString('en-US')} VC`
}

/** token 数量 / a token count */
export function formatTokens(count: number): string {
  return `${count.toLocaleString('en-US')} tokens`
}

/** 时间戳（epoch ms）→ ISO 文本；空值如实显示破折号 / epoch ms → ISO text; absent shows a dash */
export function formatTime(epoch: number | null | undefined): string {
  return epoch === null || epoch === undefined ? '—' : new Date(epoch).toISOString()
}

/** 状态词（未知状态回显原词，不猜）/ a status label (an unknown word echoes back, never guessed) */
export function statusOf(status: string): string {
  return STATUS_LABELS[status] ?? status
}

/** 尚无数据 / no data */
export function noData(what: string): string {
  return `**尚无数据 / no data**：${what}`
}

/** 筛选无结果（与"尚无数据"分开说）/ filter matched nothing (kept apart from "no data") */
export function filteredEmpty(filter: string): string {
  return `**筛选无结果 / filter matched nothing**：当前筛选（${filter}）没有匹配项；清除筛选即可看到全部。`
}

/** 本区暂不可用（其余区照常读）/ this section is unavailable (other sections still read) */
export function unavailable(what: string, why: string): string {
  return `**此区暂不可用 / unavailable**：${what}——${why}`
}

/** 筛选无效（筛选保留，可重试）/ an invalid filter (filters kept, retry available) */
export function queryInvalid(message: string): string {
  return `**筛选无效 / invalid filter**：${message}；清除无效筛选后重试。`
}

/** 读取失败的原因文本（结构化错误带码）/ the failure reason as text (a structured error carries its code) */
export function failureText(what: string, error: unknown): string {
  const reason = error instanceof EconomyError
    ? `${error.message}（${error.code}${error.retryable ? '，可重试 / retryable' : ''}）`
    : error instanceof Error ? error.message : String(error)
  return `**读取失败 / failed**：${what}——${reason}`
}
