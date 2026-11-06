/**
 * HTTP response helpers shared by the gate handlers.
 *
 * Every refusal in this plugin is the same minimal 401 plus a structured
 * `code` in the body: the browser learns what to fix, an operator learns what
 * happened, and nobody learns whether a *different* key would have worked.
 *
 * 门禁处理器共用的 HTTP 响应辅助。
 *
 * 本插件的每次拒绝都是同一个最小 401，body 里带结构化 `code`：浏览器知道该修
 * 什么，运维知道发生了什么，而没有任何人能借此判断“另一个 key 是否会成功”。
 * @module src/respond
 */

import type { GateFailure, GateResponse } from './types.js'

/** HTML index response content type. HTML 入口响应的 content type。 */
export const HTML_TYPE = 'text/html; charset=utf-8'

/** Refusals are never cached; a stale decision must not outlive the key. 拒绝不缓存；过期判定不能长于 key 生命周期。 */
const NO_STORE = { 'cache-control': 'no-store' }

/**
 * Write a 303 redirect that carries the gate's no-store policy.
 * @param res - the response to own.
 * @param location - absolute or document-relative target.
 */
export function redirect(res: GateResponse, location: string): void {
  res.writeHead(303, { ...NO_STORE, location, 'referrer-policy': 'no-referrer' })
  res.end()
}

/** Render one refusal body as plain text, code first. 以纯文本渲染拒绝体，code 在前。 */
function failureBody(failure: GateFailure): string {
  return `${failure.code}: request refused by the dsh web api-key gate\n`
}

/**
 * Write a structured 401.
 * @param res - the response to own.
 * @param failure - the stable code and machine-readable fields.
 */
export function refuse(res: GateResponse, failure: GateFailure): void {
  res.writeHead(failure.status, {
    ...NO_STORE,
    'content-type': 'text/plain; charset=utf-8',
  })
  res.end(failureBody(failure))
}

/** Write an HTML body with the gate's no-store policy. 以门禁的 no-store 策略写 HTML 响应体。 */
export function html(res: GateResponse, body: string): void {
  res.writeHead(200, { ...NO_STORE, 'content-type': HTML_TYPE })
  res.end(body)
}

/**
 * Write an HTML page with an explicit status.
 *
 * A HEAD request carries the GET status and headers without a body, so the
 * page's metadata is still described correctly.
 *
 * 以显式状态码写 HTML 页面。
 *
 * HEAD 请求只带 GET 的状态与响应头、不带正文，页面的元信息因此仍被正确描述。
 * @param res - the response to own.
 * @param body - the HTML document.
 * @param status - the HTTP status to send.
 * @param bodiless - whether the request was HEAD. 请求是否为 HEAD。
 */
export function page(res: GateResponse, body: string, status: number, bodiless = false): void {
  res.writeHead(status, { ...NO_STORE, 'content-type': HTML_TYPE })
  res.end(bodiless ? undefined : body)
}
