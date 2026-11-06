/**
 * The wire contract the Gateway enforces on this page's Remote contribution.
 *
 * The Host methods compile without TypeScript metadata, so the Gateway derives
 * each descriptor's parameter list from the method signature. A contribution
 * whose descriptor disagrees is refused with `gateway/arguments-invalid`, and
 * the page then shows a load error with an empty roster — the exact failure
 * this package shipped once. These rows pin the descriptor, so a future edit
 * fails here instead of in the browser.
 * 本页面远端 contribution 必须满足的线上契约。
 *
 * 宿主方法没有编译出 TypeScript 元数据，Gateway 因此从方法签名推导每个描述符的参数
 * 列表。描述符不一致的 contribution 会被 `gateway/arguments-invalid` 拒绝，页面随之
 * 显示加载错误与空名册——本包曾经真的这样发布过。下面几行钉住描述符，将来的改动会在
 * 这里失败，而不是在浏览器里失败。
 */

import { describe, expect, it } from 'vitest'
import { personRemote } from '../src/client/remote.ts'

/** Every endpoint the Host service exports. 宿主服务导出的每个端点。 */
const ENDPOINTS = ['list', 'read', 'create', 'update', 'depart', 'restore'] as const

describe('person remote descriptor | 人的远端描述符', () => {
  it('declares the six exported endpoints | 声明六个导出端点', () => {
    expect(personRemote.descriptors.map(row => row.method).sort()).toEqual([...ENDPOINTS].sort())
  })

  it('gives every endpoint the Host\'s single "request" parameter | 每个端点都带宿主唯一的 request 参数', () => {
    for (const descriptor of personRemote.descriptors) {
      expect(descriptor.parameters.map(row => ({ name: row.name, wire: row.wire, source: row.source })))
        .toEqual([{ name: 'request', wire: 'request', source: 'json' }])
      expect(descriptor.invocation).toEqual({ kind: 'direct' })
    }
  })

  it('accepts the object the page actually sends for each endpoint | 接受页面实际发送的对象', () => {
    const request = {
      name: 'Ada',
      professions: ['standard'],
      primaryProfession: 'standard',
      story: 'She wrote the first algorithm.',
      id: 'agent_ada',
    }
    for (const descriptor of personRemote.descriptors) {
      // 描述符的严格输入对象是线上 `args` 的契约；页面把整个业务对象放在 request 里。
      // The descriptor's strict input object is the wire `args` contract; the
      // page puts the whole business object inside `request`.
      expect(descriptor.input({ strict: true }).create().safeParse({ request }).success).toBe(true)
    }
  })
})
