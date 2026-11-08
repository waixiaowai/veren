/**
 * The agent-person service: storage orchestration and the agent/created bind.
 * agent-person 服务：存储编排与 agent/created 绑定。
 *
 * The service owns no policy; validation and decisions live in policy.ts. The
 * bind path subscribes to the awaited `agent/created` serial event, so a
 * binding is in place before the first turn by framework guarantee; the
 * handler never throws and always returns undefined.
 * 服务只做编排；策略在 policy.ts。绑定订阅被 await 的 `agent/created` serial 事件，
 * 框架保证绑定先于首回合；处理器绝不抛错且始终返回 undefined。
 */

import { Context, Service } from '@deepseek-ai/cordis';
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import { defineToken } from '@veren/core';
import { AgentPersonError, AgentPersonToken, AGENT_PERSON_SERVICE, PERSON_OWNER_PREFIX, personOwnerRef } from './protocol.js';
import type { AgentPersonId, AgentPersonInput, AgentPersonPatch, AgentPersonView, AgentSessionBinding } from './protocol.js';
import { applyPatch, decidePolicyBinding, toView, validateCreate } from './policy.js';
import type { BindingRow, PersonRow } from './policy.js';
import { BINDING_TABLE_NAME, PERSON_TABLE_NAME, bindingDomain, personDomain } from './domain.js';
// 类型-only：拉取 dsh 各面的 declaration merging —— `agent/created` 事件与 ctx.storageDomain。
// type-only: pull the dsh declaration merges — the agent/created event and ctx.storageDomain.
import type {} from '@deepseek-ai/dsh-agent';
import type { KvTable } from '@deepseek-ai/dsh-storage-domain';

/**
 * The internal Cordis registration key of the service class. It must differ
 * from {@link AGENT_PERSON_SERVICE}: the public facade is registered onto the
 * latter through `ctx.reflect.provide`, and Cordis refuses a second
 * registration of an already-taken name — using one string for both would
 * throw `service "agent-person" has been registered` on load.
 * 服务类的内部 Cordis 注册键。它必须与 {@link AGENT_PERSON_SERVICE} 不同：公共门面经
 * `ctx.reflect.provide` 注册在后一个键上，而 Cordis 拒绝重复注册已占用的名字——两者
 * 共用一个字符串会在加载时抛 `service "agent-person" has been registered`。
 */
const SERVICE_CLASS_KEY = 'agent-person-service';

/** The service token, doubling as the plugin display name. 服务令牌，兼作插件显示名。 */
export const AgentPersonServiceToken = defineToken<AgentPersonService>(SERVICE_CLASS_KEY);

/** The opened tables this service works through. 服务使用的已打开表。 */
interface Tables {
  readonly persons: KvTable<string, PersonRow>;
  readonly bindings: KvTable<string, BindingRow>;
}

/**
 * The agent-person service definition. Its capabilities are also reachable as
 * a Cordis service through {@link AgentPersonServiceToken}.
 * agent-person 服务定义。其能力同时以 Cordis 服务形式经 {@link AgentPersonServiceToken} 可达。
 */
export class AgentPersonService extends TypertRemoteService {
  /**
   * 只有 storageDomain 是硬依赖：缺它身份无处可存，必须挂起。agents 与
   * agentPresets 都经 ctx.get 读（可选增强：无注册表时策略绑定退化为默认人）。
   * Only storageDomain is a hard dependency: without it identity has nowhere to
   * live and pending is correct. agents and agentPresets are read through
   * ctx.get (optional enhancements: no registry degrades binding to defaults).
   */
  static inject = ['storageDomain'] as const;

  /** The opened tables, set during init. init 期间赋值的表句柄。 */
  private tables!: Tables;
  /** The preset roster ids, refreshed on every roster read. preset 名册 id，每次读名册时刷新。 */
  private professionCache: ReadonlySet<string> = new Set();
  /** Whether at least one person exists (policy fast path). 是否存在至少一个人（策略快路径）。 */
  private hasPersons = false;

  constructor(ctx: Context, readonly config: AgentPersonConfig) {
    // 服务类的内部注册键与公共服务键分开（见 SERVICE_CLASS_KEY 的说明）：公共门面
    // 由下面的 reflect.provide 注册到 AGENT_PERSON_SERVICE（'agent-person'），那才是
    // 全仓库消费方解析的键。wire namespace 必须显式给 'agent-person'，因为 client 侧
    // 端点是 /api/agent-person/*，它不随服务键变化。
    // The service class registers under its own internal key (SERVICE_CLASS_KEY); the
    // public facade is registered onto AGENT_PERSON_SERVICE by reflect.provide below,
    // and that is the key every consumer resolves. The wire namespace must be explicit:
    // the client's endpoints are /api/agent-person/* and do not follow the service key.
    super(ctx, SERVICE_CLASS_KEY, { namespace: 'agent-person' });
    // 公共门面令牌与内部服务令牌指向同一注册（同字符串键，两次注册是幂等的名称覆盖）。
    // The public facade token and the internal service token name the same registration.
    ctx.reflect.provide(AgentPersonToken, this);
  }

  protected async [Service.init](): Promise<void> {
    const [personsDomain, bindingsDomain] = await Promise.all([
      this.ctx.storageDomain.open(personDomain),
      this.ctx.storageDomain.open(bindingDomain),
    ]);
    const persons = personsDomain.table(PERSON_TABLE_NAME) as KvTable<string, PersonRow>;
    const bindings = bindingsDomain.table(BINDING_TABLE_NAME) as KvTable<string, BindingRow>;
    this.tables = { persons, bindings };
    this.hasPersons = persons.size > 0;
    // 域名登记（device-id 同款）：卸载时关域，释放域名供后续 open。/
    // Domain registration (device-id style): close on unload so the name frees for a later open.
    this.ctx.effect(() => async () => { await Promise.all([personsDomain.close(), bindingsDomain.close()]) }, 'agent-person/domains');
    // Bind every created agent before its first turn; never throw, never intercept.
    // 在首回合前绑定每个新建 agent；绝不抛错、绝不拦截。
    this.ctx.on('agent/created', ({ agent }) => this.onAgentCreated(agent));
  }

  /** The bound view of one session. 一个会话的绑定视图。 */
  async personOf(sessionId: string): Promise<AgentPersonView | null> {
    const binding = this.tables.bindings.get(sessionId);
    if (binding === undefined) return null;
    const row = this.tables.persons.get(binding.personId);
    return row === undefined ? null : toView(row);
  }

  /**
   * The one ownership entry of the whole repository: the canonical
   * `person:<id>` owner ref of the person bound to one session.
   *
   * An unbound session refuses with `AGENT_PERSON_UNBOUND` instead of falling
   * back to the profession preset. Ownership has no anonymous form: a preset is
   * a capability, and data filed under it would outlive the person who wrote
   * it and leak across every person running that preset.
   *
   * 全仓库唯一的归属入口：某会话所绑定之人的规范 `person:<id>` 归属引用。
   *
   * 未绑定会话抛 `AGENT_PERSON_UNBOUND`，而不是退回职业预设。归属没有匿名形态：预设
   * 是能力，按预设归档的数据会活得比写入者更久，并在所有跑该预设的人之间串门。
   */
  async ownerOf(sessionId: string): Promise<string> {
    const view = await this.personOf(sessionId);
    if (view === null) {
      throw new AgentPersonError(
        AgentPersonError.Code.Unbound,
        `session ${sessionId} has no bound person, so its owner cannot be resolved`,
        { sessionId },
      );
    }
    return personOwnerRef(view.id);
  }

  /** Every person, departed included. 全部人，含离职。 */
  /**
   * Every person, departed included. The `request` parameter is the SRC wire
   * contract: the gateway derives parameter names from the JavaScript
   * signature, so a no-arg method would refuse the client's `request` field
   * (notebook's `owners(request)` is the same shape).
   * 全部人，含离职。`request` 参数是 SRC wire 契约：gateway 从 JS 签名推导参数名，
   * 无参方法会拒掉 client 的 `request` 字段（notebook 的 `owners(request)` 同形）。
   */
  @Remote('list')
  async list(request: Record<string, never>): Promise<readonly AgentPersonView[]> {
    void request;
    return [...this.tables.persons.entries()].map(([, row]) => toView(row))
      .sort((a, b) => a.createdAt - b.createdAt || a.name.localeCompare(b.name));
  }

  /** One person by id. 按 id 取一人。 */
  @Remote('read')
  async read(request: { readonly id: AgentPersonId }): Promise<AgentPersonView> {
    const row = this.tables.persons.get(request.id);
    if (row === undefined) throw new AgentPersonError(AgentPersonError.Code.NotFound, `no person ${request.id}`, { id: request.id });
    return toView(row);
  }

  /** Create one person. 创建一人。 */
  @Remote('create')
  async create(request: AgentPersonInput): Promise<AgentPersonView> {
    const known = await this.professionIds();
    const row = validateCreate(request, known, Date.now());
    await this.tables.persons.put(row.id, row);
    this.hasPersons = true;
    return toView(row);
  }

  /** Patch one person; the wire object carries `id` plus the patch fields. 修改一人；线上对象带 `id` 与补丁字段。 */
  @Remote('update')
  async update(request: { readonly id: AgentPersonId } & AgentPersonPatch): Promise<AgentPersonView> {
    const { id, ...patch } = request;
    const row = this.tables.persons.get(id);
    if (row === undefined) throw new AgentPersonError(AgentPersonError.Code.NotFound, `no person ${id}`, { id });
    const known = await this.professionIds();
    const next = applyPatch(row, patch as AgentPersonPatch, known, Date.now());
    await this.tables.persons.put(id, next);
    return toView(next);
  }

  /** Mark one person departed. 标记离职。 */
  @Remote('depart')
  async depart(request: { readonly id: AgentPersonId }): Promise<AgentPersonView> {
    return await this.setDeparted(request.id, Date.now());
  }

  /** Clear the departed mark. 撤销离职。 */
  @Remote('restore')
  async restore(request: { readonly id: AgentPersonId }): Promise<AgentPersonView> {
    return await this.setDeparted(request.id, undefined);
  }

  /**
   * Bind one session explicitly. Refuses a session that already started, and a
   * departed person. 显式绑定一个会话。已开跑的会话与离职的人都会拒绝。
   */
  async bind(sessionId: string, personId: AgentPersonId, professionId?: string): Promise<AgentSessionBinding> {
    const row = this.tables.persons.get(personId);
    if (row === undefined) throw new AgentPersonError(AgentPersonError.Code.NotFound, `no person ${personId}`, { personId });
    if (row.departedAt !== undefined) {
      throw new AgentPersonError(AgentPersonError.Code.Departed, `person ${row.name} is departed`, { personId });
    }
    const profession = professionId ?? row.primaryProfession;
    if (!row.professions.includes(profession)) {
      throw new AgentPersonError(AgentPersonError.Code.Invalid,
        `person ${row.name} does not hold profession ${JSON.stringify(profession)}`, { personId, profession });
    }
    await this.refuseIfStarted(sessionId);
    return await this.writeBinding(sessionId, row, profession, 'explicit');
  }
  /** The configured default person of one profession, for host callers. 某职业的配置默认人，供宿主调用方使用。 */
  async defaultFor(professionId: string): Promise<AgentPersonView | null> {
    const candidates = [...this.tables.persons.entries()].map(([, row]) => row)
      .filter(row => row.departedAt === undefined && row.professions.includes(professionId));
    const primary = candidates.find(row => row.primaryProfession === professionId);
    const chosen = primary ?? candidates[0];
    return chosen === undefined ? null : toView(chosen);
  }

  /** One serial `agent/created` handler: bind by policy and install the prompt face. 一个 serial agent/created 处理器：按策略绑定并装提示词面。 */
  private async onAgentCreated(agent: { readonly id: string; readonly session: { readonly header: { readonly agentPreset?: string } }; readonly ctx: Context }): Promise<undefined> {
    try {
      if (this.tables.bindings.get(agent.id) !== undefined) return undefined;
      await this.refreshProfessionCache();
      const rows = [...this.tables.persons.entries()].map(([, row]) => row);
      const row = decidePolicyBinding({
        agentPreset: agent.session.header.agentPreset,
        autoBind: this.config.autoBind,
        defaultPersonId: this.config.defaultPerson,
        persons: rows,
      });
      if (row === null) return undefined;
      const profession = agent.session.header.agentPreset ?? row.primaryProfession;
      if (!row.professions.includes(profession)) return undefined;
      const binding = await this.writeBinding(agent.id, row, profession, 'policy');
      this.installPromptFace(agent.ctx, row, binding);
    } catch (error) {
      // A personality plugin must never stop the host: log and let the session run anonymous.
      // 人格插件绝不能拖停宿主：记日志，让会话以匿名身份继续。
      this.ctx.logger.warn(`agent-person: binding failed for ${agent.id}: ${String(error)}`);
    }
    return undefined;
  }

  /** The durable binding write. 绑定的持久化写入。 */
  private async writeBinding(sessionId: string, row: PersonRow, professionId: string, source: AgentSessionBinding['source']): Promise<AgentSessionBinding> {
    const binding: BindingRow = { sessionId, personId: row.id, professionId, source, boundAt: Date.now() };
    await this.tables.bindings.put(sessionId, binding);
    return { sessionId, personId: row.id as AgentSessionBinding['personId'], professionId, source };
  }

  /** The first-turn gate shared with agentPresets.select's semantics. 与 agentPresets.select 同语义的首回合闸门。 */
  private async refuseIfStarted(sessionId: string): Promise<void> {
    // turnBoundary 是 dsh-agent-loop 注册的会话投影；stateOf 取的是 Session 对象，
    // 不是 id——先经 agents 注册表解析；解析不到（冷会话/无注册表）或投影键缺席都
    // 视为"未开跑"，绝不因防御路径抛错挡住绑定。
    // The turnBoundary is the session projection registered by dsh-agent-loop;
    // stateOf takes the Session object, not an id — resolve through the agents
    // registry first. An unresolvable (cold/absent registry) session or a
    // missing key reads as "not started"; the defensive path must never throw.
    try {
      const agents = this.ctx.get('agents') as { get?: (id: string) => { session: unknown } | undefined } | undefined;
      const session = agents?.get?.(sessionId)?.session;
      if (session === undefined) return;
      const projections = this.ctx.get('sessionProjections') as { stateOf?: (session: never, key: 'turnBoundary') => { openTurnStartSeq: number | null; lastTurn: number } | undefined } | undefined;
      const boundary = projections?.stateOf?.(session as never, 'turnBoundary');
      if (boundary === undefined) return;
      if (boundary.openTurnStartSeq !== null || boundary.lastTurn > 0) {
        throw new AgentPersonError(AgentPersonError.Code.AlreadyStarted, `session ${sessionId} already started`, { sessionId });
      }
    } catch (error: unknown) {
      if (error instanceof AgentPersonError) throw error;
      // 投影读取失败按"无法判定"处理：放行绑定并留痕，不挡身份。
      // A projection read failure is "undecidable": allow the bind and log,
      // never block identity on the defensive path.
      this.ctx.logger.warn(`agent-person: turn-boundary read failed for ${sessionId}; allowing bind: ${String(error)}`);
    }
  }

  /**
   * Install the prompt variables and the identity section on one agent scope.
   * 也被宿主探针经 Cordis 服务面直接驱动（同一条安装路径，不经伪造事件）。
   * Also driven directly by host probes through the Cordis service face (the
   * same install path, without fabricated events).
   */
  installPromptFace(agentCtx: Context, row: PersonRow, binding: AgentSessionBinding): void {
    const profession = binding.professionId;
    // 变量必须无条件注册：插值是严格的，缺值会让整次装配抛错。
    // Variables must be registered unconditionally: interpolation is strict and a missing value throws.
    agentCtx.effect(() => {
      const disposeVariables = agentCtx.systemPrompt.variable('person_name', () => row.name);
      const disposeNickname = agentCtx.systemPrompt.variable('person_nickname', () => row.nickname ?? row.name);
      const disposeStory = agentCtx.systemPrompt.variable('person_story', () => this.config.injectStory ? row.story ?? '' : '');
      return () => { disposeVariables(); disposeNickname(); disposeStory(); };
    }, 'agent-person/variables');
    if (row.story !== undefined && this.config.injectStory) {
      agentCtx.effect(() => agentCtx.systemPrompt.section({
        name: 'person:identity',
        order: agentCtx.systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX') + 1,
        text: `You are ${row.name}${profession === undefined ? '' : `, working as the ${profession} specialist`}. ${row.story}`,
      }), 'agent-person/identity-section');
    }
  }

  /** Refresh the roster cache from the preset registry. 从 preset 注册表刷新名册缓存。 */
  private async refreshProfessionCache(): Promise<void> {
    const registry = this.ctx.get('agentPresets') as { list?: () => Promise<readonly { id: string }[]> } | undefined;
    if (registry?.list === undefined) return;
    try {
      const rows = await registry.list();
      this.professionCache = new Set(rows.map(row => row.id));
    } catch (error) {
      this.ctx.logger.warn(`agent-person: preset roster read failed: ${String(error)}`);
    }
  }

  /** The roster ids for validation. 供校验用的名册 id。 */
  private async professionIds(): Promise<ReadonlySet<string>> {
    await this.refreshProfessionCache();
    return this.professionCache;
  }

  /** The departed-state transition shared by depart/restore. depart/restore 共用的离职状态转移。 */
  private async setDeparted(id: AgentPersonId, departedAt: number | undefined): Promise<AgentPersonView> {
    const row = this.tables.persons.get(id);
    if (row === undefined) throw new AgentPersonError(AgentPersonError.Code.NotFound, `no person ${id}`, { id });
    const next: PersonRow = { ...row, ...(departedAt === undefined ? { departedAt: undefined } : { departedAt }), updatedAt: Date.now() };
    if (departedAt === undefined) delete next.departedAt;
    await this.tables.persons.put(id, next);
    return toView(next);
  }
}

/** The normalized plugin config. 归一化的插件配置。 */
export interface AgentPersonConfig {
  /** Whether policy binding runs when a session names no person. 会话未指名人时是否跑策略绑定。 */
  readonly autoBind: boolean;
  /** The fallback person id when the profession has no default. 职业无默认人时的兜底人 id。 */
  readonly defaultPerson: string | undefined;
  /** Whether the story enters the prompt. 故事是否进提示词。 */
  readonly injectStory: boolean;
  /** Kept for the profile-page contract; age never enters the prompt. 为资料页契约保留；年龄不进提示词。 */
  readonly injectAge: boolean;
}
