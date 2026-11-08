/**
 * @veren/agent-person - the agent-person identity contracts.
 * @veren/agent-person - 智能体"人"身份契约。
 *
 * A person is the durable identity layer a profession (an agent preset) cannot
 * carry: name, nickname, profile-only age, URL avatar and story. Data ownership
 * follows the person, capability follows the profession, and a session pins the
 * pair it started with.
 * 人是职业（agent preset）承载不了的那层持久身份：姓名、昵称、仅资料页的年龄、
 * URL 头像与故事。数据归属跟人，能力跟职业，会话钉住它出发时的二元组。
 */

import { defineToken } from '@veren/core';

/** The stable agent-person service facade. 稳定的智能体"人"服务门面。 */
export abstract class AgentPerson {
  /** Every person, departed ones included and visibly marked. 全部人；离职者带可见标记。 */
  abstract list(): Promise<readonly AgentPersonView[]>;
  /** One person by id; rejects with {@link AgentPersonError} `not-found` when absent. 按 id 取一人；不存在抛 `not-found`。 */
  abstract read(request: { readonly id: AgentPersonId }): Promise<AgentPersonView>;
  /**
   * Create one person; professions are validated against the preset roster.
   * 创建一人；职业集合对照 preset 名册校验。
   */
  abstract create(input: AgentPersonInput): Promise<AgentPersonView>;
  /**
   * Patch the editable fields of one person. Edits change future renders only.
   * 修改一人的可编辑字段。修改只影响之后的渲染。
   */
  abstract update(request: { readonly id: AgentPersonId } & AgentPersonPatch): Promise<AgentPersonView>;
  /** Mark one person departed; data is retained and new bindings are refused. 标记离职；数据保留，新绑定拒绝。 */
  abstract depart(request: { readonly id: AgentPersonId }): Promise<AgentPersonView>;
  /** Clear the departed mark of one person. 撤销离职标记。 */
  abstract restore(request: { readonly id: AgentPersonId }): Promise<AgentPersonView>;
  /**
   * Bind one session to one person before its first turn; refuses a session
   * that already started. 在首回合前把会话绑到人；已开跑的会话拒绝。
   */
  abstract bind(sessionId: string, personId: AgentPersonId, professionId?: string): Promise<AgentSessionBinding>;
  /** The bound person of one session, or null when none. 会话绑定的人；未绑为 null。 */
  abstract personOf(sessionId: string): Promise<AgentPersonView | null>;
}

/** The service token other plugins consume. 其他插件消费的服务令牌。 */
export const AgentPersonToken = defineToken<AgentPerson>('agent-person');

/** The branded id of one person. 一个人的 branded id。 */
export type AgentPersonId = string & { readonly __agentPersonId: unique symbol };

/** One person as consumers read it. 消费方读到的一个人。 */
export interface AgentPersonView {
  readonly id: AgentPersonId;
  readonly name: string;
  readonly nickname?: string;
  /** Profile-only; never enters the prompt. 仅资料页；不进提示词。 */
  readonly age?: number;
  /** A URL string only; no binary is ever stored. 仅 URL 字符串；不存二进制。 */
  readonly avatarUrl?: string;
  readonly story?: string;
  /** Every profession this person may run. 此人可跑的全部职业。 */
  readonly professions: readonly string[];
  /** The profession new sessions pick by default. 新会话默认选择的职业。 */
  readonly primaryProfession: string;
  /** Epoch ms when the person was marked departed, when it is. 离职时间戳；在职时缺席。 */
  readonly departedAt?: number;
  readonly createdAt: number;
  readonly updatedAt: number;
}

/** The input of {@link AgentPerson.create}. 创建一个人的输入。 */
export interface AgentPersonInput {
  readonly name: string;
  readonly nickname?: string;
  readonly age?: number;
  readonly avatarUrl?: string;
  readonly story?: string;
  readonly professions: readonly string[];
  readonly primaryProfession?: string;
}

/** The editable fields of one person. 一个人的可编辑字段。 */
export interface AgentPersonPatch {
  readonly name?: string;
  readonly nickname?: string | null;
  readonly age?: number | null;
  readonly avatarUrl?: string | null;
  readonly story?: string | null;
  readonly professions?: readonly string[];
  readonly primaryProfession?: string;
}

/** The binding of one session to one person. 一个会话到一个人的绑定。 */
export interface AgentSessionBinding {
  readonly sessionId: string;
  readonly personId: AgentPersonId;
  /** The profession this session pinned. 本会话钉住的职业。 */
  readonly professionId: string;
  /** How the binding was decided. 绑定的决定方式。 */
  readonly source: 'explicit' | 'policy';
}

/** The structured error of the agent-person domain. 本域的结构化错误。 */
export class AgentPersonError extends Error {
  /** Stable machine-readable codes. 稳定的机器可读错误码。 */
  static readonly Code = {
    NotFound: 'AGENT_PERSON_NOT_FOUND',
    Invalid: 'AGENT_PERSON_INVALID',
    Departed: 'AGENT_PERSON_DEPARTED',
    ProfessionUnknown: 'AGENT_PERSON_PROFESSION_UNKNOWN',
    AlreadyStarted: 'AGENT_PERSON_ALREADY_STARTED',
  } as const;

  constructor(readonly code: string, message: string, readonly detail: Record<string, unknown> = {}) {
    super(message);
    this.name = 'AgentPersonError';
  }
}
