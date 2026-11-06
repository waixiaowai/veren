/**
 * Webhook 地址的 SSRF 防护（automation.md T5）：内网、回环、链路本地与非 HTTP(S)
 * 地址一律拒绝，并在拒绝句里说清原因。
 *
 * 保存时做静态判定（主机名字面量 + 字面量 IP 段）。**如实记录的边界**：DNS 解析出来的
 * 地址（DNS rebinding）只能在投递时按解析结果再判一次，本仓当前没有那一步——所以这里
 * 挡的是"直接把内网地址写进端点"这条最常见的路径，不是全部路径。
 * The webhook address SSRF guard (automation.md T5): an internal, loopback,
 * link-local or non-HTTP(S) address is refused, with the reason in the sentence.
 * The save-time check is static (hostname literals and literal IP ranges). An
 * honestly recorded boundary: an address that only resolves into the internal
 * network (DNS rebinding) could only be caught by judging the resolved address at
 * delivery time, which this repository does not do yet — so this stops the common
 * path (writing an internal address into the endpoint), not every path.
 * @module @veren/postiz/webhook/guard
 */

/** 拒绝原因（null=允许）/ the refusal reason (null = allowed) */
export type AddressVerdict = { readonly ok: true } | { readonly ok: false, readonly reason: string }

/** 明确禁止的主机名 / the explicitly forbidden hostnames */
const FORBIDDEN_HOSTS: ReadonlySet<string> = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata',
  'metadata.google.internal',
  'instance-data',
  '0.0.0.0',
  '[::]',
])

/**
 * 判定一个端点地址是否允许保存。
 * Judges whether one endpoint address may be saved.
 */
export function judgeWebhookAddress(rawUrl: string): AddressVerdict {
  const parsed = parseUrl(rawUrl)
  if (parsed === undefined) return { ok: false, reason: '端点地址不是合法的 http/https URL' }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, reason: `端点只支持 http/https，当前是 ${parsed.protocol.replace(':', '')}` }
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (FORBIDDEN_HOSTS.has(host) || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')) {
    return { ok: false, reason: `不允许把 Webhook 指向内网/本机地址（${host}）` }
  }
  const literal = privateIpv4Of(host) ?? privateIpv6Of(host)
  return literal === undefined ? { ok: true } : { ok: false, reason: `不允许把 Webhook 指向内网/本机地址（${literal}）` }
}

/** 解析 URL（坏地址返回 undefined）/ parses the url (a malformed one answers undefined) */
function parseUrl(rawUrl: string): URL | undefined {
  try {
    return new URL(rawUrl)
  } catch {
    return undefined
  }
}

/** 私有/保留 IPv4 段判定 / the private and reserved IPv4 ranges */
function privateIpv4Of(host: string): string | undefined {
  const parts = host.split('.')
  if (parts.length !== 4) return undefined
  const octets = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : Number.NaN))
  if (octets.some((octet) => !Number.isFinite(octet) || octet < 0 || octet > 255)) return undefined
  const [a = 0, b = 0] = octets
  if (a === 10 || a === 127 || a === 0) return `${String(a)}.x.x.x 段`
  if (a === 169 && b === 254) return '169.254.x.x（链路本地）'
  if (a === 172 && b >= 16 && b <= 31) return '172.16–31.x.x 段'
  if (a === 192 && b === 168) return '192.168.x.x 段'
  if (a === 100 && b >= 64 && b <= 127) return '100.64–127.x.x（运营商级 NAT）'
  return undefined
}

/** 私有/保留 IPv6 判定 / the private and reserved IPv6 ranges */
function privateIpv6Of(host: string): string | undefined {
  if (!host.includes(':')) return undefined
  if (host === '::1' || host === '::') return '回环/未指定 IPv6'
  if (host.startsWith('fc') || host.startsWith('fd')) return 'fc00::/7（唯一本地）'
  if (host.startsWith('fe80')) return 'fe80::/10（链路本地）'
  if (host.startsWith('::ffff:')) {
    const tail = host.slice('::ffff:'.length)
    const mapped = privateIpv4Of(tail)
    return mapped === undefined ? undefined : `IPv4 映射地址（${mapped}）`
  }
  return undefined
}
