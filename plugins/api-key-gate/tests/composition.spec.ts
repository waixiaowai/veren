/**
 * Real Loader composition: the plugin is loaded through a `cordis.yml` and a
 * real HttpServer binds a real socket, so route registration, exact-path
 * matching, and disposal are proven against the actual carrier rather than a
 * double.
 *
 * Only the external `connection` service is provided as a stub: it belongs to
 * the official Connection package, which needs credentials and launch
 * configuration a unit test cannot own. Everything the plugin actually
 * composes with — the Loader, the webserver, and the socket — is real.
 *
 * 真实 Loader 组合：插件经 `cordis.yml` 加载，真实 HttpServer 绑定真实 socket，
 * 因此路由注册、exact 路径匹配与卸载都是在真实载体上验证的，而非替身。
 *
 * 只有外部 `connection` 服务以桩形式提供：它属于官方 Connection 包，需要单测无法
 * 拥有的凭据与启动配置。插件真正组合的一切——Loader、webserver 与 socket——都是
 * 真实的。
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import Include from '@deepseek-ai/cordis-plugin-include'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import HttpServer from '@deepseek-ai/dsh-host-webserver'
import * as ApiKeyGate from '../src/index.ts'

/** The key the composed profile configures. 组合 profile 配置的 key。 */
const KEY = 'composed-fixed-key'

/** The token the stubbed Connection reports as current. 桩 Connection 报告的当次 token。 */
const PROCESS_TOKEN = 'composed-process-token'

let root: string | undefined
let context: Context | undefined

afterEach(async () => {
  await context?.fiber.dispose()
  context = undefined
  authorizeMode = 'refuse'
  authorizeCalls = []
  if (root !== undefined) await rm(root, { recursive: true, force: true })
  root = undefined
})

/**
 * How the stubbed official authorization answers one request.
 * 桩官方授权对一次请求的应答方式。
 */
type AuthorizeMode =
  /** Refuse and write nothing, as a rejected token does. 拒绝且不写响应，与 token 被拒一致。 */
  | 'refuse'
  /** Mint the browser cookie and redirect, then report false. 铸出浏览器 Cookie 并重定向，然后返回 false。 */
  | 'mint'
  /** Admit an already-exchanged browser; the caller must serve the index. 放行已兑换的浏览器；调用方须自行提供入口页。 */
  | 'serve'

let authorizeMode: AuthorizeMode = 'refuse'
let authorizeCalls: string[] = []

/**
 * Boot a real Loader composition with the webserver and this plugin.
 * 启动一个含 webserver 与本插件的真实 Loader 组合。
 * @returns the bound port and the live context.
 */
async function boot(): Promise<{ port: number, context: Context }> {
  root = await mkdtemp(join(tmpdir(), 'dsh-api-key-gate-loader-'))
  const configPath = join(root, 'cordis.yml')
  // The plugin owns `exact /`, so it must render the index itself; give it a
  // real file to read, exactly as a deployment's frontend dist would provide.
  // 本插件占用 `exact /`，必须自行渲染入口页；给它一个真实文件，与部署的
  // 前端 dist 提供的一致。
  const distIndex = join(root, 'index.html')
  await writeFile(distIndex, '<!doctype html><html><head><title>t</title></head><body>spa</body></html>', 'utf8')
  await writeFile(configPath, [
    '- name: \'@deepseek-ai/dsh-host-webserver\'',
    '  config:',
    '    host: \'127.0.0.1\'',
    '    port: 0',
    '- name: \'@veren/web-api-key-gate\'',
    '  config:',
    `    apiKey: '${KEY}'`,
    `    distIndex: '${distIndex.replaceAll('\\', '/')}'`,
    '',
  ].join('\n'))

  const live = new Context()
  live.baseUrl = pathToFileURL(root).href + '/'
  // The official Connection service needs credentials and launch facts; the
  // gate consumes only these members of its public handle.
  // 官方 Connection 服务需要凭据与启动事实；门禁只消费其公共句柄的这些成员。
  live.provide('connection', {
    authenticatedUrl: (base: string) => `${base}?token=${PROCESS_TOKEN}`,
    authorizeIndex: (req: { url?: string }, res: { writeHead: Function, end: Function }) => {
      authorizeCalls.push(req.url ?? '')
      if (authorizeMode === 'mint') {
        res.writeHead(303, { location: './', 'set-cookie': 'dsh-auth-test=v1.a.b; Path=/' })
        res.end()
        return false
      }
      return authorizeMode === 'serve'
    },
    admit: () => ({ peer: {} }),
    browserPeer: {},
  } as never)
  await live.plugin(Loader)
  live.loader.builtins.include = Include
  const modules = new Map<string, unknown>([
    ['@deepseek-ai/dsh-host-webserver', HttpServer],
    ['@veren/web-api-key-gate', ApiKeyGate],
  ])
  live.loader.internal = {
    version: 'v2',
    async import(specifier: string) {
      if (!modules.has(specifier)) throw new Error(`unexpected Loader import: ${specifier}`)
      return modules.get(specifier)
    },
  } as unknown as NonNullable<typeof live.loader.internal>
  await live.loader.create({
    name: 'cordis:include',
    config: { path: pathToFileURL(configPath).href },
  })
  await live.loader.await()
  const port = (live.get('webServer') as HttpServer).port
  if (port === undefined) throw new Error('composition: the webserver did not bind a port')
  return { port, context: live }
}

/** Fetch one path without following redirects. 抓取一个路径且不跟随重定向。 */
async function get(port: number, path: string, headers: Record<string, string> = {}): Promise<Response> {
  return fetch(`http://127.0.0.1:${String(port)}${path}`, { redirect: 'manual', headers })
}

describe('web-api-key-gate real Loader composition', () => {
  it('answers the bare entry with the key page over a real socket', async () => {
    const booted = await boot()
    context = booted.context
    const response = await get(booted.port, '/')
    expect(response.status).toBe(401)
    expect(response.headers.get('content-type')).toContain('text/html')
    const body = await response.text()
    expect(body).toContain('name="apiKey"')
    expect(body).toContain('<form method="get" action="/">')
    expect(body).toContain('Continue / 继续')
    expect(response.headers.get('set-cookie')).toBeNull()
  })

  it('shows the wrong-key hint on the real page and never mints a cookie', async () => {
    const booted = await boot()
    context = booted.context
    const response = await get(booted.port, '/?apiKey=wrong-key')
    expect(response.status).toBe(401)
    const body = await response.text()
    expect(body).toContain('Incorrect access key')
    expect(body).not.toContain('wrong-key')
    expect(response.headers.get('set-cookie')).toBeNull()
  })

  it('redirects a correct key to the current process token', async () => {
    const booted = await boot()
    context = booted.context
    const response = await get(booted.port, `/?apiKey=${KEY}`)
    expect(response.status).toBe(303)
    const location = response.headers.get('location')
    expect(location).not.toBeNull()
    expect(new URL(location!).searchParams.get('token')).toBe(PROCESS_TOKEN)
    // The exchange URL must keep the authority the browser is browsing.
    // 兑换 URL 必须保留浏览器实际访问的 authority。
    expect(new URL(location!).host).toBe(`127.0.0.1:${String(booted.port)}`)
    expect(response.headers.get('referrer-policy')).toBe('no-referrer')
  })

  it('gates /index.html through the same key decision', async () => {
    const booted = await boot()
    context = booted.context
    expect((await get(booted.port, '/index.html')).status).toBe(401)
    expect((await get(booted.port, `/index.html?apiKey=${KEY}`)).status).toBe(303)
  })

  it('removes its routes when the composed fiber is disposed', async () => {
    const booted = await boot()
    context = booted.context
    expect((await get(booted.port, `/?apiKey=${KEY}`)).status).toBe(303)
    await booted.context.fiber.dispose()
    context = undefined
    // A disposed context has closed its listener; the port must refuse now.
    // 已卸载的 context 关闭了监听器；该端口此刻必须拒绝连接。
    await expect(get(booted.port, `/?apiKey=${KEY}`)).rejects.toThrow()
  })

  it('delegates the launch-token exchange hop instead of judging it by key', async () => {
    authorizeMode = 'mint'
    authorizeCalls = []
    const booted = await boot()
    context = booted.context
    const response = await get(booted.port, `/?token=${PROCESS_TOKEN}`)
    // The official exchange owns this response: a 303 must not become the key
    // gate's 401.
    // 这一响应归官方兑换所有：303 绝不能变成 key 门禁的 401。
    expect(response.status).toBe(303)
    expect(response.headers.get('set-cookie')).toContain('dsh-auth-')
    expect(authorizeCalls).toEqual([`/?token=${PROCESS_TOKEN}`])
  })

  it('serves the index itself once the official authorization admits', async () => {
    authorizeMode = 'serve'
    authorizeCalls = []
    const booted = await boot()
    context = booted.context
    const response = await get(booted.port, '/', { cookie: 'dsh-auth-test=v1.a.b' })
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('text/html')
    const body = await response.text()
    // The plugin owns exact `/`, so the index is its own render output.
    // 本插件占用 exact `/`，入口页因此来自它自己的渲染产物。
    expect(body).toContain('spa')
    expect(body).toContain('<base href="./">')
    expect(authorizeCalls).toHaveLength(1)
  })
})
