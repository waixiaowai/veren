/**
 * The browser-side Remote definition for the `agent-person` namespace.
 *
 * The Host's `@Remote` face is generated from its type model; this package
 * lives outside that workspace, so it builds the same contribution by hand
 * with `createTypertRemoteInfo` (the notebook-ui precedent). Result and
 * parameter schemas stay loose on purpose: the Host owns the fields, and the
 * page must keep rendering after the Host adds one.
 *
 * `agent-person` 命名空间的浏览器侧远端定义。
 *
 * 宿主的 `@Remote` 面由其类型模型生成；本包在检出仓库之外，因此按 notebook-ui
 * 先例用 `createTypertRemoteInfo` 手工构造同样的 contribution。结果与参数 schema
 * 刻意保持宽松：字段归宿主所有，宿主加一个字段页面也必须继续渲染。
 *
 * @module @veren/agent-person-ui/client/remote
 */

import { z } from 'zod'
import { createTypertRemoteInfo } from '@deepseek-ai/dsh-typert-protocol/remote-info'
import type { TypertRemoteCodecSpec, TypertRemoteParameterSpec } from '@deepseek-ai/dsh-typert-protocol'

/** One person as the page renders it. 页面渲染的一个人。 */
export interface PersonView {
  readonly id: string
  readonly name: string
  readonly nickname?: string
  readonly age?: number
  readonly avatarUrl?: string
  readonly story?: string
  readonly professions: readonly string[]
  readonly primaryProfession: string
  readonly departedAt?: number
  readonly createdAt: number
  readonly updatedAt: number
}

/** A Remote call result: the committed value, or the Host's structured refusal. */
export type PersonRemoteResult<Value> =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly error: { readonly code: string; readonly message: string } }

/** The create payload the page builds. 页面构造的创建载荷。 */
export interface NewPersonInput {
  readonly name: string
  readonly nickname?: string
  readonly age?: number
  readonly avatarUrl?: string
  readonly story?: string
  readonly professions: readonly string[]
  readonly primaryProfession?: string
}

/** The patch payload the page builds. 页面构造的修改载荷。 */
export interface PersonPatchInput {
  readonly id: string
  readonly name?: string
  readonly nickname?: string | null
  readonly age?: number | null
  readonly avatarUrl?: string | null
  readonly story?: string | null
  readonly professions?: readonly string[]
  readonly primaryProfession?: string
}

/** The mounted `ctx.remote['agent-person']` surface. */
export interface PersonRemoteApi {
  /** List every person, departed included. 全部人，含离职。 */
  readonly list: (request: Record<string, never>) => Promise<PersonRemoteResult<readonly PersonView[]>>
  /** Read one person. 读一个人。 */
  readonly read: (request: { readonly id: string }) => Promise<PersonRemoteResult<PersonView>>
  /** Create one person. 创建一人。 */
  readonly create: (request: NewPersonInput) => Promise<PersonRemoteResult<PersonView>>
  /** Patch one person. 修改一人。 */
  readonly update: (request: PersonPatchInput) => Promise<PersonRemoteResult<PersonView>>
  /** Mark one person departed. 标记离职。 */
  readonly depart: (request: { readonly id: string }) => Promise<PersonRemoteResult<PersonView>>
  /** Clear the departed mark. 撤销离职。 */
  readonly restore: (request: { readonly id: string }) => Promise<PersonRemoteResult<PersonView>>
}

const PERSON_SCHEMA = z.looseObject({
  id: z.string(),
  name: z.string(),
  nickname: z.string().optional(),
  age: z.number().optional(),
  avatarUrl: z.string().optional(),
  story: z.string().optional(),
  professions: z.array(z.string()),
  primaryProfession: z.string(),
  departedAt: z.number().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
})

const ID_REQUEST = z.looseObject({ id: z.string() })
const CREATE_REQUEST = z.looseObject({
  name: z.string(),
  nickname: z.string().optional(),
  age: z.number().optional(),
  avatarUrl: z.string().optional(),
  story: z.string().optional(),
  professions: z.array(z.string()),
  primaryProfession: z.string().optional(),
})
const UPDATE_REQUEST = z.looseObject({
  id: z.string(),
  name: z.string().optional(),
  nickname: z.string().nullable().optional(),
  age: z.number().nullable().optional(),
  avatarUrl: z.string().nullable().optional(),
  story: z.string().nullable().optional(),
  professions: z.array(z.string()).optional(),
  primaryProfession: z.string().optional(),
})
const LIST_REQUEST = z.looseObject({})

/** Host service key owning these endpoints; the wire namespace is `agent-person`. */
const SERVICE = 'agent-person'

/** One strict codec over a Zod factory. */
function codec(typeSymbol: string, create: () => z.ZodType): TypertRemoteCodecSpec {
  return { mode: 'strict', typeSymbol, create }
}

/** One required parameter, keyed by its Host parameter name. */
function parameter(name: string, typeSymbol: string, create: () => z.ZodType): TypertRemoteParameterSpec {
  const spec = codec(typeSymbol, create)
  return { name, wire: name, source: 'json', codec: spec, strictCodec: spec }
}

/** One direct invocation with one parameter and one result. */
function method(
  exportName: string,
  description: string,
  typeSymbol: string,
  parameters: readonly TypertRemoteParameterSpec[],
  result: () => z.ZodType,
): Record<string, unknown> {
  return {
    [`agent-person/${exportName}`]: {
      service: SERVICE,
      description,
      invocation: { kind: 'direct' },
      parameters: [...parameters],
      result: codec(`agent-person:${typeSymbol}:result`, result),
    },
  }
}

export const personRemote = createTypertRemoteInfo({
  package: '@veren/agent-person',
  methods: {
    ...method('list', 'List every person, departed included.', 'list', [
      parameter('request', 'agent-person:list:request', () => LIST_REQUEST),
    ], () => z.array(PERSON_SCHEMA)),
    ...method('read', 'Read one person.', 'read', [
      parameter('request', 'agent-person:read:request', () => ID_REQUEST),
    ], () => PERSON_SCHEMA),
    ...method('create', 'Create one person.', 'create', [
      parameter('request', 'agent-person:create:request', () => CREATE_REQUEST),
    ], () => PERSON_SCHEMA),
    ...method('update', 'Patch one person.', 'update', [
      parameter('request', 'agent-person:update:request', () => UPDATE_REQUEST),
    ], () => PERSON_SCHEMA),
    ...method('depart', 'Mark one person departed.', 'depart', [
      parameter('request', 'agent-person:depart:request', () => ID_REQUEST),
    ], () => PERSON_SCHEMA),
    ...method('restore', 'Clear the departed mark.', 'restore', [
      parameter('request', 'agent-person:restore:request', () => ID_REQUEST),
    ], () => PERSON_SCHEMA),
  } as Record<string, never>,
}, z)
