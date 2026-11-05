/**
 * The install gate: the middleware that answers every business route with 428
 * until the site finishes installing.
 *
 * bootstrap.md key decision 1 is the reason this exists and the reason it is
 * first: 未安装实例一旦暴露公网，任何人都可能抢先创建站长 — a fresh instance that
 * answers business requests before it has an owner is a site someone else can
 * claim. The gate therefore fails closed and its allow-list is explicit: only the
 * installer paths and the two reads the install page needs to render.
 *
 * 安装闸门：在站点安装完成之前，对每条业务路由回答 428 的中间件。
 *
 * bootstrap.md 关键决策 1 正是它存在、也是它排在最前的原因：未安装实例一旦暴露公网，任何人都可能抢先创建站长——
 * 一个在拥有站长之前就回答业务请求的新实例，是一个别人可以抢先占下的站点。因此闸门默认拒绝，其放行清单是显式的：
 * 只有安装相关路径，以及安装页渲染所需的两个读取。
 *
 * @module @veren/forum-bootstrap/gate
 */

/** The HTTP status the gate answers with (errors.md §1). 闸门回答的 HTTP 状态码（errors.md §1）。 */
export const INSTALL_REQUIRED_STATUS = 428

/** The allow-list: paths that answer before installation finishes. 放行清单：安装完成之前即回答的路径。 */
export const INSTALL_ALLOWED_PATHS: readonly string[] = [
  '/api/install/status',
  '/api/install/test_db_connection',
  '/api/install/install',
  '/api/config/configs',
  '/api/user/current',
]

/**
 * Whether a request may pass before the site is installed.
 *
 * Prefix matching is deliberate rather than loose: `/api/install/status?x=1` must
 * pass, but `/api/installer-anything` must not, so the comparison strips the query
 * and requires a segment boundary.
 * 请求是否可在站点安装前通过。前缀匹配是刻意而不是松散的：`/api/install/status?x=1` 必须通过，但
 * `/api/installer-anything` 不能，因此比较时剥掉查询串并要求段边界。
 * @param path - the raw request path.
 * @returns true when the path is on the allow-list.
 */
export function isInstallPath(path: string): boolean {
  const index = path.indexOf('?')
  const clean = index === -1 ? path : path.slice(0, index)
  return INSTALL_ALLOWED_PATHS.some(allowed => clean === allowed || clean.startsWith(`${allowed}/`))
}

/**
 * Decide whether one request may proceed.
 *
 * `installed` is passed in rather than read here so the gate stays pure and the
 * caller decides when to pay for the read.
 * 判定一次请求是否可继续。`installed` 由调用方传入而不是在这里读取，因此闸门保持纯函数，由调用方决定何时支付这次
 * 读取的成本。
 * @param installed - whether the site finished installing.
 * @param path - the raw request path.
 * @returns `true` when the request may proceed, `false` when it must answer 428.
 */
export function mayPassInstallGate(installed: boolean, path: string): boolean {
  if (installed) return true
  return isInstallPath(path)
}

/** The refusal body the gate answers with, in the site's envelope shape. 闸门回答的拒绝体，形状为站点的信封。 */
export interface InstallRequiredBody {
  readonly success: false
  readonly data: null
  readonly message: '站点尚未安装'
  readonly errorCode: -1
}

/**
 * The refusal body for a request the gate stops.
 * @returns the envelope the transport writes with status 428.
 */
export function installRequiredBody(): InstallRequiredBody {
  return { success: false, data: null, message: '站点尚未安装', errorCode: -1 }
}
