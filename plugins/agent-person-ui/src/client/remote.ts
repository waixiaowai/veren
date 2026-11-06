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
  /**
   * List every person, departed included. The named-args shape mirrors the
   * host signature (`list(request)`): the wire field is `request`, so the
   * caller passes it explicitly instead of a bare `{}`.
   * 全部人，含离职。named-args 形状镜像宿主签名（`list(request)`）：wire 字段是
   * `request`，调用方显式传它而不是裸 `{}`。
   */
  readonly list: (named: { request: Record<string, never> }) => Promise<PersonRemoteResult<readonly PersonView[]>>
  /** Read one person. 读一个人。 */
  readonly read: (named: { request: { readonly id: string } }) => Promise<PersonRemoteResult<PersonView>>
  /** Create one person. 创建一人。 */
  readonly create: (named: { request: NewPersonInput }) => Promise<PersonRemoteResult<PersonView>>
  /** Patch one person. 修改一人。 */
  readonly update: (named: { request: PersonPatchInput }) => Promise<PersonRemoteResult<PersonView>>
  /** Mark one person departed. 标记离职。 */
  readonly depart: (named: { request: { readonly id: string } }) => Promise<PersonRemoteResult<PersonView>>
  /** Clear the departed mark. 撤销离职。 */
  readonly restore: (named: { request: { readonly id: string } }) => Promise<PersonRemoteResult<PersonView>>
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

/** The preset roster as the page reads it: the deployment's agent professions. 页面读取的 preset 名册：部署的 agent 职业。 */
const PRESET_ROSTER_SCHEMA = z.looseObject({
  presets: z.array(z.looseObject({ id: z.string() })),
})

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

/**
 * One direct invocation with the Host's single `request` parameter and one
 * result.
 *
 * The Host methods compile without TypeScript metadata (the plugin build emits
 * plain JavaScript), so the Gateway reads their parameter names from the method
 * signature at call time and matches the wire `args` object exactly: the
 * descriptor becomes `[{ name: 'request', wire: 'request', source: 'json' }]`.
 * Minting that parameter here — and nowhere else — is what keeps the six
 * endpoints from drifting into `unexpected "request"` or `missing …` refusals.
 * 一个直调端点：宿主唯一的 `request` 参数加一个结果。
 *
 * 宿主方法没有编译出 TypeScript 元数据（插件产物是纯 JavaScript），Gateway 因此在
 * 调用时从方法签名读取参数名，并与线上 `args` 精确匹配：描述符是
 * `[{ name: 'request', wire: 'request', source: 'json' }]`。只在这里产生该参数，
 * 六个端点才不会各自漂移成 `unexpected "request"` 或 `missing …` 拒绝。
 */
function method(
  exportName: string,
  description: string,
  requestSchema: () => z.ZodType,
  result: () => z.ZodType,
): Record<string, unknown> {
  return {
    [`agent-person/${exportName}`]: {
      service: SERVICE,
      description,
      invocation: { kind: 'direct' },
      parameters: [parameter('request', `agent-person:${exportName}:request`, requestSchema)],
      result: codec(`agent-person:${exportName}:result`, result),
    },
  }
}

export const personRemote = createTypertRemoteInfo({
  package: '@veren/agent-person',
  methods: {
    ...method('list', 'List every person, departed included.', () => LIST_REQUEST, () => z.array(PERSON_SCHEMA)),
    ...method('read', 'Read one person.', () => ID_REQUEST, () => PERSON_SCHEMA),
    ...method('create', 'Create one person.', () => CREATE_REQUEST, () => PERSON_SCHEMA),
    ...method('update', 'Patch one person.', () => UPDATE_REQUEST, () => PERSON_SCHEMA),
    ...method('depart', 'Mark one person departed.', () => ID_REQUEST, () => PERSON_SCHEMA),
    ...method('restore', 'Clear the departed mark.', () => ID_REQUEST, () => PERSON_SCHEMA),
  } as Record<string, never>,
}, z)

/**
 * The `agentPresets` namespace, mounted by the Host's preset registry — the
 * source of a person's professions. Declaring it here is what lets the panel
 * offer `standard` (and any other deployment preset) before a first person
 * exists; the registry row itself stays optional on the Host side, where an
 * absent registry simply narrows the choices.
 * `agentPresets` 命名空间，由宿主的 preset 注册表挂载——人的职业来源。在这里声明它，
 * 面板才能在名册为空时也提供 `standard`（以及部署的其它预设）；注册表行在宿主侧仍是
 * 可选的，缺席只是可选项变少。
 */
export const presetRemote = createTypertRemoteInfo({
  package: '@deepseek-ai/dsh-agent-preset-registry',
  methods: {
    'agentPresets/list': {
      service: 'agentPresets',
      description: 'Read the selection roster.',
      invocation: { kind: 'direct' },
      parameters: [],
      result: codec('agentPresets:list:result', () => PRESET_ROSTER_SCHEMA),
    },
  },
}, z)
