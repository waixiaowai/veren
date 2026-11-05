/**
 * The HTTP layer: one envelope, one pipeline, no business rules.
 *
 * api.md describes a surface, not a policy; every rule it mentions belongs to a
 * module below. This package therefore owns exactly what the design assigns to the
 * transport: the envelope shape, the page shapes, the request order, the mapping
 * from a structured refusal to a wire body, and the route table. Nothing here
 * decides whether a member may do something — it asks `@veren/forum-access` — and
 * nothing here interprets content state — it returns what `@veren/forum-publish`
 * decided.
 *
 * HTTP 层：一个信封、一条流水线、没有业务规则。
 *
 * api.md 描述的是一个面而不是一套策略；它提到的每条规则都属于下面的某个模块。因此本包只拥有设计指派给传输层的
 * 东西：信封形状、分页形状、请求顺序、从结构化拒绝到线上报文的映射，以及路由表。这里没有任何东西判定成员能否做某
 * 事——它去问 `@veren/forum-access`——也没有任何东西解释内容状态——它原样返回 `@veren/forum-publish` 的结论。
 *
 * @module @veren/forum-http
 */

export type { CursorPage, Envelope, OffsetPage } from './envelope.ts'
export { cursorPage, envelopeOf, fail, ok, offsetPage } from './envelope.ts'

export type {
  HttpRequest, HttpResponse, PipelineDeps, RouteEntry, RouteHandler, RouteMatch,
} from './pipeline.ts'
export { findRoute, matchPath, runPipeline } from './pipeline.ts'
