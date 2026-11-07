/**
 * The browser's data seam for the economy panel.
 *
 * It reads the same `/economy/api` routes the host mounts and never throws into
 * React: a failure becomes a value the panel renders. The acting subject is kept
 * here because every request must carry it; switching it is what makes a stale
 * response unable to land in the new subject's screen (the source's sequence
 * guard drops it).
 *
 * 经济面板的浏览器数据接缝。
 *
 * 它读取宿主挂载的同一套 `/economy/api` 路由，绝不把异常抛进 React：失败变成一个由面板渲染的值。
 * 执行中的主体保存在这里，因为每个请求都必须携带它；切换主体正是让旧响应无法落进新主体屏幕的原因
 * （源的序号守卫会丢弃它）。
 *
 * @module @veren/economy-ui/client/api
 */

/** The prefix the host mounts. 宿主挂载的前缀。 */
export const API_PREFIX = '/economy/api'

/** The identity one request acts as. 一个请求执行时使用的主体。 */
export interface Subject {
  readonly personId: string
  readonly controllerId: string
}

/** One selectable person identity from the deployment directory. 部署目录里可选的人身份。 */
export type IdentityEntry = Subject

/** A refusal carrying the service's stable code. 携带服务稳定码的拒绝。 */
export class EconomyApiError extends Error {
  /**
   * @param code - the stable code from the service.
   * @param message - the displayable reason.
   */
  constructor(readonly code: string, message: string) {
    super(message)
    this.name = 'EconomyApiError'
  }
}

/** One response envelope. 一个响应信封。 */
interface Envelope<T> {
  readonly ok: boolean
  readonly data?: T
  readonly code?: string
  readonly message?: string
}

/** The typed read/write surface the source binds. 源绑定的类型化读写面。 */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

/** One economy API client bound to a subject. 绑定到某个主体的经济 API 客户端。 */
export class EconomyClient {
  /**
   * @param fetchImpl - the fetch implementation, bound once.
   * @param subjectOf - reads the current subject; absent means the panel waits.
   */
  constructor(
    private readonly fetchImpl: FetchLike,
    private readonly subjectOf: () => Subject | undefined,
  ) {}

  /**
   * Send one request and unwrap its envelope.
   * @param method - the HTTP method.
   * @param path - the mount-relative path.
   * @param body - the JSON body, for POST.
   * @param query - the query string values.
   * @returns the data.
   * @throws EconomyApiError when the host refuses.
   */
  async request<T>(method: 'GET' | 'POST', path: string, body?: unknown, query: Readonly<Record<string, string>> = {}): Promise<T> {
    const subject = this.subjectOf()
    if (subject === undefined) throw new EconomyApiError('ECON_IDENTITY_REQUIRED', 'no acting subject selected')
    const search = new URLSearchParams(query).toString()
    const response = await this.fetchImpl(`${API_PREFIX}${path}${search === '' ? '' : `?${search}`}`, {
      method,
      headers: {
        'content-type': 'application/json',
        'x-economy-actor': subject.personId,
        'x-economy-controller': subject.controllerId,
      },
      ...(method === 'POST' ? { body: JSON.stringify(body ?? {}) } : {}),
    })
    const envelope = await response.json() as Envelope<T>
    if (!envelope.ok) throw new EconomyApiError(envelope.code ?? 'ECON_INTERNAL', envelope.message ?? 'request refused')
    return envelope.data as T
  }

  /** Read the caller's overview. 读调用方的首页。 */
  async overview<T>(): Promise<T> {
    return await this.request<T>('GET', '/overview', undefined, { since: '0' })
  }

  /**
   * Read the whole economy through the audited founder view. It needs no acting
   * subject and can never move money.
   *
   * 经审计的创始人视图读取全生态。不需要执行主体，也永远不会移动资金。
   */
  async operator<T>(): Promise<T> {
    const response = await this.fetchImpl(`${API_PREFIX}/operator`, {
      method: 'GET', headers: { 'content-type': 'application/json' },
    })
    const envelope = await response.json() as Envelope<T>
    if (!envelope.ok) throw new EconomyApiError(envelope.code ?? 'ECON_INTERNAL', envelope.message ?? 'request refused')
    return envelope.data as T
  }

  /** List the person identities that already hold an account, so the founder can
   * pick the identity to inspect instead of typing opaque ids. The directory never
   * carries balances and works before a subject is chosen.
   *
   * 列出已有账户的人身份，让创始者从目录里选要查看的身份，而不是手打不透明 id。目录不含余额，且在选择
   * 主体之前就能读取。
   */
  async identities<T>(): Promise<T> {
    const response = await this.fetchImpl(`${API_PREFIX}/identities`, {
      method: 'GET', headers: { 'content-type': 'application/json' },
    })
    const envelope = await response.json() as Envelope<T>
    if (!envelope.ok) throw new EconomyApiError(envelope.code ?? 'ECON_INTERNAL', envelope.message ?? 'request refused')
    return envelope.data as T
  }

  /** List quests by status. 按状态列任务。 */
  async quests<T>(status: string): Promise<T> {
    return await this.request<T>('GET', '/quests', undefined, { status })
  }

  /** Read one quest with its evidence. 读一条任务及其证据。 */
  async quest<T>(questId: string): Promise<T> {
    return await this.request<T>('GET', `/quests/${encodeURIComponent(questId)}`)
  }

  /** Publish one quest. 发布一条任务。 */
  async publishQuest<T>(input: { readonly title: string; readonly reward: number; readonly acceptance: readonly string[] }): Promise<T> {
    return await this.request<T>('POST', '/quests', {
      title: input.title, reward: input.reward, acceptance: input.acceptance,
      idempotencyKey: `ui-${String(Date.now())}-${String(Math.random()).slice(2, 8)}`,
    })
  }

  /** Claim one quest. 接取一条任务。 */
  async claimQuest<T>(questId: string): Promise<T> {
    return await this.request<T>('POST', `/quests/${encodeURIComponent(questId)}/claim`, {})
  }

  /** Submit one delivery. 提交一次交付。 */
  async deliverQuest<T>(questId: string, summary: string): Promise<T> {
    return await this.request<T>('POST', `/quests/${encodeURIComponent(questId)}/deliver`, { summary })
  }

  /** Decide one quest. 裁决一条任务。 */
  async settleQuest<T>(questId: string, verdict: string, reason: string): Promise<T> {
    return await this.request<T>('POST', `/quests/${encodeURIComponent(questId)}/settle`, { verdict, reason })
  }

  /** Cancel one quest. 取消一条任务。 */
  async cancelQuest<T>(questId: string): Promise<T> {
    return await this.request<T>('POST', `/quests/${encodeURIComponent(questId)}/cancel`, {})
  }

  /** Search the market. 搜索市场。 */
  async market<T>(): Promise<T> {
    return await this.request<T>('GET', '/market')
  }

  /** Buy one listing: quote, then order. 购买一条目录：先报价，再下单。 */
  async buyListing<T>(listingId: string): Promise<T> {
    const quote = await this.request<Record<string, unknown>>('GET', `/market/${encodeURIComponent(listingId)}/quote`)
    return await this.request<T>('POST', '/orders', {
      quote, idempotencyKey: `ui-${String(Date.now())}-${String(Math.random()).slice(2, 8)}`,
    })
  }

  /** List the caller's licenses. 列调用方的授权。 */
  async inventory<T>(): Promise<T> {
    return await this.request<T>('GET', '/inventory')
  }

  /** Read the caller's wallet. 读调用方的钱包。 */
  async wallet<T>(): Promise<T> {
    return await this.request<T>('GET', '/wallet', undefined, { since: '0' })
  }

  /** Save the caller's budget for itself. 保存调用方给自己的预算。 */
  async saveAllowance<T>(input: { readonly vcLimit: number; readonly approvalAbove: number }): Promise<T> {
    const subject = this.subjectOf()
    return await this.request<T>('POST', '/allowances', {
      personId: subject?.personId, personControllerId: subject?.controllerId,
      vcLimit: input.vcLimit, modelTokenLimit: 1_000_000, requiresApprovalAbove: input.approvalAbove, period: 'day',
    })
  }

  /** List the caller's production orders. 列调用方的生产单。 */
  async crafts<T>(): Promise<T> {
    return await this.request<T>('GET', '/craft', undefined, { authorId: this.subjectOf()?.personId ?? '' })
  }

  /** Create one production draft. 创建一张生产草稿。 */
  async createCraft<T>(input: {
    readonly title: string
    readonly kind: 'tool' | 'skill'
    readonly price: number
    readonly evidence: readonly string[]
  }): Promise<T> {
    return await this.request<T>('POST', '/crafts', {
      kind: input.kind, title: input.title, artifactRef: `artifact://ui/${input.title}`, dependencies: [],
      testEvidence: input.evidence, price: input.price, licenseMode: 'permanent',
      idempotencyKey: `ui-craft-${String(Date.now())}-${String(Math.random()).slice(2, 8)}`,
    })
  }

  /** Pay one production order's review fee. 支付一张生产单的审核费。 */
  async fundCraft<T>(craftId: string): Promise<T> {
    return await this.request<T>('POST', `/crafts/${encodeURIComponent(craftId)}/fund`, {})
  }

  /** Advance one production order. 推进一张生产单。 */
  async advanceCraft<T>(craftId: string): Promise<T> {
    return await this.request<T>('POST', `/crafts/${encodeURIComponent(craftId)}/advance`, { to: 'testing' })
  }

  /** Approve one production order. 通过一张生产单。 */
  async reviewCraft<T>(craftId: string): Promise<T> {
    return await this.request<T>('POST', `/crafts/${encodeURIComponent(craftId)}/review`, { verdict: 'approve' })
  }

  /** Read the published parameters and health. 读已发布参数与健康。 */
  async policy<T>(): Promise<T> {
    return await this.request<T>('GET', '/policy')
  }

  /** Publish one parameter version. 发布一个参数版本。 */
  async savePolicy<T>(input: {
    readonly marketFeeBps: number
    readonly craftReviewFee: number
    readonly starterBudget: number
  }): Promise<T> {
    return await this.request<T>('POST', '/policy', input)
  }
}
