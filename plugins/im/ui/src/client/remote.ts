/**
 * The browser-side Remote definition for the `im` namespace.
 *
 * The Web client reaches Host services through a Remote contribution mounted
 * with `ctx.remote.$mount`; the shipped contributions are generated inside the
 * Harness checkout and this package lives outside it, so `createTypertRemoteInfo`
 * builds the same contribution by hand. This file is the one client-side
 * counterpart of the host's `gateway-remote.ts` endpoints.
 *
 * `im` 命名空间的浏览器侧远端定义。
 *
 * Web 客户端通过 `ctx.remote.$mount` 挂载的 Remote contribution 访问宿主服务；随发行版
 * 交付的 contribution 在 Harness 检出仓库内生成，而本包在其之外，因此用
 * `createTypertRemoteInfo` 手工构造同样的 contribution。本文件是宿主 `gateway-remote.ts`
 * 端点的唯一客户端对应物。
 *
 * @module @veren/im-ui/client/remote
 */

import { z } from 'zod'
import { createTypertRemoteInfo } from '@deepseek-ai/dsh-typert-protocol/remote-info'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
import { codec, parameter, type ImRemoteResult } from './remote-shared.ts'

/**
 * 视图类型只有一份：直接引宿主源码的那份声明，不再在此处抄一遍同形接口。
 * `import type` 在打包时被 esbuild 整条擦除，客户端不会因此把服务端代码打进来。
 *
 * The view types live in exactly one place — the Host source — so this module
 * forwards them instead of restating the same shapes. `import type` is erased
 * by esbuild at bundle time, so no server code reaches the client bundle.
 */
import type { ImAccount, ImPersonContact, ImPersonView } from '../../../core/src/index.ts'
import type { ImIntakeStatusView } from '../../../core/src/intake-types.ts'
import type { ActivitySnapshot } from './activity-source.ts'
// 会话域的视图类型在 `conv-remote.ts` 里转发；这里重导出，既有导入路径不变。
// The conversation domain's view types are forwarded by `conv-remote.ts`; this
// module re-exports them so existing import paths keep working.
export type { ImAccount, ImPersonContact, ImPersonView, ImIntakeStatusView }
export type { Message, Room, RoomMember, RoomWorkspaceOption, UnreadCount, RoomsSnapshot, ImConvApi } from './conv-remote.ts'
export { convRemote } from './conv-remote.ts'
export type { ImRemoteResult } from './remote-shared.ts'
export { codec, parameter } from './remote-shared.ts'



/**
 * The editable profile of one person: what the people tab's editor sends.
 * Addresses are provider-owned and are not edited by hand here.
 * 一位人员的可编辑档案：人员页签编辑器提交的内容。地址由 provider 持有，不在此手工编辑。
 */
export interface PersonDraft {
  readonly displayName: string
  readonly realName?: string
  readonly aliases?: readonly string[]
  readonly contacts?: readonly ImPersonContact[]
  readonly bio?: string
  readonly notes?: string
}

/** One authorization attempt as the bind wizard renders it. */
export interface BindWizardView {
  readonly bindId: string
  readonly status: 'pending' | 'scanned' | 'needs-code' | 'bound' | 'expired' | 'failed'
  readonly qrDataUrl?: string
  readonly expiresAt?: number
  readonly account?: ImAccount
  readonly error?: { readonly code: string; readonly message: string }
}

/** Everything the page renders from the Host in one read. */
export interface ImCatalog {
  readonly accounts: readonly ImAccount[]
  readonly people: readonly ImPersonView[]
  readonly intake: ImIntakeStatusView
}

/** One roster view as the host publishes it: owner, default agent, presets. */
/** 宿主发布的参与者视图：所有者、默认智能体、preset。 */
export interface ImParticipant {
  readonly id: string
  readonly kind: 'human' | 'agent' | string
  readonly displayName: string
  /** The DSH preset behind this agent; absent for the owner and the default agent. */
  readonly presetId?: string
  /** One sentence on what the agent is for, when the preset declares one. */
  readonly description?: string
  /** Extra names this participant answers to in messages. */
  readonly aliases?: readonly string[]
}

/** The page's snapshot: the catalog plus the bind wizard's live state. */
export interface ImSnapshot {
  readonly catalog: ImCatalog
  /** The participant roster: owner, default agent, and every declared preset. */
  readonly participants: readonly ImParticipant[]
  /** `loading` is republished only before the first successful read. */
  readonly status: 'loading' | 'ready' | 'error'
  /** Whether an authoritative read has ever succeeded. */
  readonly settled: boolean
  readonly error: string
  /** The bind wizard; `active: false` means the card is closed. */
  readonly bind: BindWizardView | undefined
}

/** Everything the page's inject face supplies: two observables and callbacks. */
export interface ImPanelInjected {
  /** The catalog observable, bound as `useIm`. */
  readonly hooks: {
    readonly im: HostObservable<ImSnapshot>
    /** The conversations observable, bound as `useRooms`. */
    readonly rooms: HostObservable<RoomsSnapshot>
    /** The live-turn observable, bound as `useActivity` (the working row). */
    /** 实时回合可观察对象，绑定为 `useActivity`（工作行）。 */
    readonly activity: HostObservable<ActivitySnapshot>
  }
  readonly onStartBind: () => void
  readonly onCloseBind: () => void
  readonly onSubmitCode: (code: string) => void
  readonly onUnbindAccount: (accountId: string) => void
  /** Create a manual contact; resolves to the host's error text, or nothing on success. */
  /** 新建一个手工联系人；成功时无返回，失败时返回宿主错误文案。 */
  readonly onCreatePerson: (input: PersonDraft) => Promise<string | undefined>
  readonly onUpdatePerson: (personId: string, input: PersonDraft) => Promise<string | undefined>
  readonly onDeletePerson: (personId: string) => Promise<string | undefined>
  readonly onRefresh: () => void
  readonly onOpenRoom: (roomId: string | undefined) => void
  readonly onRoomsRefresh: () => void
  /** Post one owner message into the open room. */
  /** 向打开中的房间写一条所有者消息。 */
  readonly onSendMessage: (body: string) => Promise<boolean>
  /** Create a conversation of either kind with the chosen members seated. */
  /** 新建会话，可选私聊/群聊并指定入座成员。 */
  readonly onCreateRoom: (input: {
    readonly title?: string
    readonly kind?: 'direct' | 'group'
    readonly memberIds?: readonly string[]
  }) => void
  /** Seat more people or agents in a group room; resolves whether they joined. */
  /** 往群聊里追加人或智能体；返回是否入座成功。 */
  readonly onInviteMembers: (roomId: string, memberIds: readonly string[]) => Promise<boolean>
  /** Unseat one member from a group room; resolves whether they were removed. */
  /** 把一名成员移出群聊；返回是否移除成功。 */
  readonly onRemoveMember: (roomId: string, memberId: string) => Promise<boolean>
  /** Bind a group room to a DSH workspace; resolves whether the host committed. */
  /** 把一个群聊房间绑定到某个 DSH 工作区；返回宿主是否写入成功。 */
  readonly onSetRoomWorkspace: (roomId: string, workspacePath: string) => Promise<boolean>
}

/** The mounted `ctx.remote.im` surface. */
export interface ImRemoteApi {
  readonly catalog: (request: { readonly intakeLimit?: number }) => Promise<ImRemoteResult<ImCatalog>>
  readonly participants: () => Promise<ImRemoteResult<{ readonly participants: readonly ImParticipant[] }>>
  readonly beginBind: (request: { readonly provider?: string; readonly label?: string }) => Promise<ImRemoteResult<BindWizardView>>
  readonly pollBind: (request: { readonly bindId: string }) => Promise<ImRemoteResult<BindWizardView>>
  readonly submitBindCode: (request: { readonly bindId: string; readonly code: string }) => Promise<ImRemoteResult<BindWizardView>>
  readonly unbindAccount: (request: { readonly accountId: string }) => Promise<ImRemoteResult<{ readonly unbound: string }>>
  readonly people: (request: { readonly query?: string }) => Promise<ImRemoteResult<{ readonly people: readonly ImPersonView[] }>>
  readonly renamePerson: (request: {
    readonly personId: string
    readonly displayName: string
  }) => Promise<ImRemoteResult<{ readonly person: ImPersonView }>>
  readonly createPerson: (request: PersonDraft) => Promise<ImRemoteResult<{ readonly person: ImPersonView }>>
  readonly updatePerson: (request: PersonDraft & {
    readonly personId: string
  }) => Promise<ImRemoteResult<{ readonly person: ImPersonView }>>
  readonly deletePerson: (request: {
    readonly personId: string
  }) => Promise<ImRemoteResult<{ readonly deleted: string }>>
  readonly intakeStatus: (request: { readonly limit?: number }) => Promise<ImRemoteResult<{ readonly intake: ImIntakeStatusView }>>
}

// ---- 请求/结果 schema（looseObject：宿主加字段不弄挂客户端）----
// ---- request/result schemas (looseObject: host additions cannot break the page) ----

const CATALOG_REQUEST = z.looseObject({})
const BEGIN_REQUEST = z.looseObject({ provider: z.string().optional(), label: z.string().optional() })
const BINDID_REQUEST = z.looseObject({ bindId: z.string() })
const CODE_REQUEST = z.looseObject({ bindId: z.string(), code: z.string() })
const UNBIND_ACCOUNT_REQUEST = z.looseObject({ accountId: z.string() })
const PEOPLE_REQUEST = z.looseObject({ query: z.string().optional() })
const RENAME_REQUEST = z.looseObject({ personId: z.string(), displayName: z.string() })
const CONTACT_SCHEMA = z.looseObject({
  kind: z.enum(['wechat', 'email', 'phone', 'other']),
  value: z.string().min(1),
  label: z.string().optional(),
})
const PERSON_DRAFT_FIELDS = {
  displayName: z.string().min(1).optional(),
  realName: z.string().optional(),
  aliases: z.array(z.string()).optional(),
  contacts: z.array(CONTACT_SCHEMA).optional(),
  bio: z.string().optional(),
  notes: z.string().optional(),
} as const
const CREATE_PERSON_REQUEST = z.looseObject(PERSON_DRAFT_FIELDS)
const UPDATE_PERSON_REQUEST = z.looseObject({ personId: z.string().min(1), ...PERSON_DRAFT_FIELDS })
const DELETE_PERSON_REQUEST = z.looseObject({ personId: z.string().min(1) })
const INTAKE_REQUEST = z.looseObject({ limit: z.number().optional() })

const ACCOUNT_SCHEMA = z.looseObject({
  id: z.string(), provider: z.string(), displayName: z.string(), status: z.string().optional(),
})
const PERSON_SCHEMA = z.looseObject({
  id: z.string(), displayName: z.string(), identityStatus: z.string().optional(),
  claimedName: z.string().optional(),
})
const INTAKE_SCHEMA = z.looseObject({
  enabled: z.boolean(), askText: z.string().optional(), counts: z.record(z.string(), z.number()).optional(),
  recent: z.array(z.looseObject({
    personId: z.string(), personName: z.string(), status: z.string(),
    askedAt: z.number(), accountAt: z.string().optional(), provider: z.string().optional(),
  })).optional(),
})
const CATALOG_SCHEMA = z.looseObject({
  accounts: z.array(ACCOUNT_SCHEMA),
  people: z.array(PERSON_SCHEMA),
  intake: INTAKE_SCHEMA,
})
const PARTICIPANT_SCHEMA = z.looseObject({
  id: z.string(), kind: z.string(), displayName: z.string(),
  presetId: z.string().optional(), description: z.string().optional(),
  aliases: z.array(z.string()).optional(),
})
const PARTICIPANTS_RESULT = z.looseObject({ participants: z.array(PARTICIPANT_SCHEMA) })
const BIND_SCHEMA = z.looseObject({
  bindId: z.string(), status: z.string(), qrDataUrl: z.string().optional(),
  expiresAt: z.number().optional(),
  account: ACCOUNT_SCHEMA.optional(),
  error: z.looseObject({ code: z.string(), message: z.string() }).optional(),
})
const PEOPLE_RESULT = z.looseObject({ people: z.array(PERSON_SCHEMA) })
const PERSON_RESULT = z.looseObject({ person: PERSON_SCHEMA })
const DELETE_PERSON_RESULT = z.looseObject({ deleted: z.string() })
const INTAKE_RESULT = z.looseObject({ intake: INTAKE_SCHEMA })

/** One direct invocation with one parameter and one result. */
function method(
  exportName: string,
  description: string,
  typeSymbol: string,
  parameters: readonly TypertRemoteParameterSpec[],
  result: () => z.ZodType,
): Record<string, unknown> {
  return {
    [`im/${exportName}`]: {
      service: 'imGateway',
      description,
      invocation: { kind: 'direct' },
      parameters: [...parameters],
      result: codec(`im:${typeSymbol}:result`, result),
    },
  }
}

export const imRemote = createTypertRemoteInfo({
  package: '@veren/im',
  methods: {
    ...method('catalog', 'One snapshot: accounts, conversations, people, intake.', 'catalog', [
      parameter('request', 'im:catalog:request', () => CATALOG_REQUEST),
    ], () => CATALOG_SCHEMA),
    ...method('participants', 'The roster: owner, default agent, and every declared preset.', 'participants', [],
      () => PARTICIPANTS_RESULT),
    ...method('beginBind', 'Start a QR authorization; the QR rides back as a data URL.', 'beginBind', [
      parameter('request', 'im:beginBind:request', () => BEGIN_REQUEST),
    ], () => BIND_SCHEMA),
    ...method('pollBind', 'Poll one authorization attempt.', 'pollBind', [
      parameter('request', 'im:pollBind:request', () => BINDID_REQUEST),
    ], () => BIND_SCHEMA),
    ...method('submitBindCode', 'Submit a verify code for a needs-code attempt.', 'submitBindCode', [
      parameter('request', 'im:submitBindCode:request', () => CODE_REQUEST),
    ], () => BIND_SCHEMA),
    ...method('unbindAccount', 'Remove an account with its credential.', 'unbindAccount', [
      parameter('request', 'im:unbindAccount:request', () => UNBIND_ACCOUNT_REQUEST),
    ], () => z.looseObject({ unbound: z.string() })),
    ...method('people', 'List or search the people directory.', 'people', [
      parameter('request', 'im:people:request', () => PEOPLE_REQUEST),
    ], () => PEOPLE_RESULT),
    ...method('renamePerson', 'Set one person display name (manual completion).', 'renamePerson', [
      parameter('request', 'im:renamePerson:request', () => RENAME_REQUEST),
    ], () => PERSON_RESULT),
    ...method('createPerson', 'Create one manual address-book contact from a profile.', 'createPerson', [
      parameter('request', 'im:createPerson:request', () => CREATE_PERSON_REQUEST),
    ], () => PERSON_RESULT),
    ...method('updatePerson', 'Update one person profile; omitted fields stay untouched.', 'updatePerson', [
      parameter('request', 'im:updatePerson:request', () => UPDATE_PERSON_REQUEST),
    ], () => PERSON_RESULT),
    ...method('deletePerson', 'Remove one person with their addresses and intake record.', 'deletePerson', [
      parameter('request', 'im:deletePerson:request', () => DELETE_PERSON_REQUEST),
    ], () => DELETE_PERSON_RESULT),
    ...method('intakeStatus', 'Read the stranger-intake switch, counts, and audit.', 'intakeStatus', [
      parameter('request', 'im:intakeStatus:request', () => INTAKE_REQUEST),
    ], () => INTAKE_RESULT),
  } as Record<string, never>,
}, z)
