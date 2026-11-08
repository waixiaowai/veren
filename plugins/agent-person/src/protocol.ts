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
import type { Context } from '@deepseek-ai/cordis';

/**
 * The one service key every consumer resolves the agent-person service by, and
 * the value of {@link AgentPersonToken}. It is a single string so a consumer
 * can name the service with a constant instead of retyping the literal; the
 * wire namespace (`agent-person`, backing `/api/agent-person/*`) is a separate
 * string owned by the service, not by this key.
 * 全仓库消费方解析 agent-person 服务所用的唯一服务键，也是 {@link AgentPersonToken} 的值。
 * 它只是一个字符串，让消费方以常量而非手抄字面量指名服务；wire 命名空间（`agent-person`，
 * 支撑 `/api/agent-person/*`）是服务自己拥有的另一个字符串，与本键分开。
 */
export const AGENT_PERSON_SERVICE = 'agent-person';

/** The person-owner namespace prefix shared with the notebook's ownership contract. 与记事本归属契约共用的"人"命名空间前缀。 */
export const PERSON_OWNER_PREFIX = 'person:';

/**
 * Compose the canonical owner ref of one person: `person:<personId>`. Every
 * plugin that keys data by owner spellslaces the same ref, so ownership has one
 * spelling and no consumer ever invents its own.
 * 拼出一个人的规范归属引用：`person:<personId>`。所有按归属给数据分键的插件都写同一个
 * 引用，归属只有一种拼法，消费方永不自行发明。
 * @param personId - The person id to wrap. 待包装的人 id。
 * @returns the `person:`-prefixed owner ref. 带 `person:` 前缀的归属引用。
 */
export function personOwnerRef(personId: string): string {
  return `${PERSON_OWNER_PREFIX}${personId}`;
}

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
  /**
   * The one ownership entry of the whole repository: the canonical
   * `person:<id>` owner ref of the person bound to one session.
   *
   * Every plugin that keys durable data by owner (the notebook, and any future
   * one) resolves ownership here instead of reading bindings itself. Unlike
   * {@link personOf}, an unbound session is a refusal, not a null: ownership
   * has no anonymous form, so there is no default to fall back to — most of all
   * not the profession preset.
   *
   * 全仓库唯一的归属入口：某会话所绑定之人的规范 `person:<id>` 归属引用。
   *
   * 所有按归属分键持久数据的插件（记事本以及将来任何插件）都在这里解析归属，而不是自己读
   * 绑定。与 {@link personOf} 不同，未绑定的会话是拒绝而不是 null：归属没有匿名形态，因此
   * 没有可回退的默认值——尤其绝不是职业预设。
   * @param sessionId - The live session id (`agent.id` === `agent.session.header.id`). 活会话 id。
   * @returns the canonical `person:<id>` owner ref. 规范的 `person:<id>` 归属引用。
   * @throws AgentPersonError with code `AGENT_PERSON_UNBOUND` when the session has no person.
   *   会话未绑人时抛 `AGENT_PERSON_UNBOUND`。
   */
  abstract ownerOf(sessionId: string): Promise<string>;
}

/** The service token other plugins consume. 其他插件消费的服务令牌。 */
export const AgentPersonToken = defineToken<AgentPerson>(AGENT_PERSON_SERVICE);

declare module '@deepseek-ai/cordis' {
  interface Context {
    /**
     * The agent-person service, reachable as `ctx['agent-person']` once the
     * plugin is declared in `inject`. Consumption inside a tool or agent scope
     * uses `ctx.get('agent-person')` instead (the property proxy is
     * topology-sensitive when the service is not a declared injection).
     * agent-person 服务：插件被 `inject` 声明后经 `ctx['agent-person']` 可达。在工具或
     * agent 作用域内消费时改用 `ctx.get('agent-person')`（服务不是声明注入时，属性代理
     * 对拓扑敏感）。
     */
    readonly 'agent-person': AgentPerson;
  }
}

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
    /** The queried session has no bound person, so ownership cannot be resolved. 被查会话未绑人，归属无法解析。 */
    Unbound: 'AGENT_PERSON_UNBOUND',
  } as const;

  constructor(readonly code: string, message: string, readonly detail: Record<string, unknown> = {}) {
    super(message);
    this.name = 'AgentPersonError';
  }
}
