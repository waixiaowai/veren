/**
 * The panel's one observable and its actions.
 *
 * Reads carry a sequence number: a response that arrives after the tab or the
 * subject changed is dropped, which is what makes switching subjects reset the
 * screen instead of showing the previous subject's numbers. Actions write through
 * the same client and then reload the current tab, so the screen always shows the
 * committed result rather than an optimistic guess.
 *
 * 面板唯一的可观察对象及其动作。
 *
 * 读取带序号：在页签或主体变化之后到达的响应会被丢弃，这正是切换主体时清屏而不是显示上一个主体数字的原因。
 * 动作经同一个客户端写入，然后重载当前页签，因此屏幕总是显示已提交结果，而不是乐观猜测。
 *
 * @module @veren/economy-ui/client/source
 */

import { EconomyApiError, type EconomyClient, type Subject } from './api.ts'
import { EMPTY_SNAPSHOT, type PanelSnapshot, type QuestDetail, type Tab } from './types.ts'

/** The observable face the panel binds. 面板绑定的可观察面。 */
export interface EconomyObservable {
  /** The current snapshot; the same reference until the fact moves. 当前快照；事实不变时引用不变。 */
  readonly getSnapshot: () => PanelSnapshot
  /** Subscribe to changes. 订阅变化。 */
  readonly subscribe: (listener: () => void) => () => void
}

/** The actions the panel may call. 面板可调用的动作。 */
export interface EconomyActions {
  readonly setTab: (tab: Tab) => Promise<void>
  readonly applySubject: (subject: Subject) => Promise<void>
  readonly refresh: () => Promise<void>
  readonly openQuest: (questId: string) => Promise<void>
  readonly publishQuest: (input: { title: string; reward: number; acceptance: readonly string[] }) => Promise<void>
  readonly claimQuest: (questId: string) => Promise<void>
  readonly deliverQuest: (questId: string, summary: string) => Promise<void>
  readonly settleQuest: (questId: string, verdict: 'approved' | 'refund' | 'disputed', reason: string) => Promise<void>
  readonly cancelQuest: (questId: string) => Promise<void>
  readonly buyListing: (listingId: string) => Promise<void>
  readonly createCraft: (input: { title: string; kind: 'tool' | 'skill'; price: number; evidence: readonly string[] }) => Promise<void>
  readonly fundCraft: (craftId: string) => Promise<void>
  readonly advanceCraft: (craftId: string) => Promise<void>
  readonly reviewCraft: (craftId: string) => Promise<void>
  readonly saveAllowance: (input: { vcLimit: number; approvalAbove: number }) => Promise<void>
  readonly savePolicy: (input: { marketFeeBps: number; craftReviewFee: number; starterBudget: number }) => Promise<void>
}

/** Read the stable code out of one thrown value. 从抛出的值里读稳定码。 */
export function codeOf(error: unknown): string {
  return error instanceof EconomyApiError ? error.code : 'ECON_INTERNAL'
}

/** The source: one snapshot, one loader per tab, one action group. 源：一份快照、每页签一个加载器、一组动作。 */
export class EconomySource {
  private snapshot: PanelSnapshot = EMPTY_SNAPSHOT
  private readonly listeners = new Set<() => void>()
  private sequence = 0

  /**
   * @param client - the API client.
   * @param initialSubject - the subject the deployment starts as, when known.
   * @param initialTab - the tab to open first; the founder view is the useful
   *   default when no identity is stored yet.
   */
  constructor(private readonly client: EconomyClient, initialSubject?: Subject, initialTab: Tab = 'home') {
    this.snapshot = { ...EMPTY_SNAPSHOT, subject: initialSubject, tab: initialTab }
  }

  /** The observable the panel binds. 面板绑定的可观察对象。 */
  get observable(): EconomyObservable {
    return {
      getSnapshot: () => this.snapshot,
      subscribe: listener => {
        this.listeners.add(listener)
        return () => { this.listeners.delete(listener) }
      },
    }
  }

  /** The actions the panel may call. 面板可调用的动作。 */
  get actions(): EconomyActions {
    return {
      setTab: async tab => { this.publish({ tab, detail: undefined, notice: undefined }); await this.load() },
      applySubject: async subject => { this.publish({ subject, overview: undefined, wallet: undefined, notice: undefined }); await this.load() },
      refresh: async () => { await this.load() },
      openQuest: async questId => { await this.act(async () => { const detail = await this.client.quest<QuestDetail>(questId); this.publish({ detail }) }) },
      publishQuest: async input => { await this.act(() => this.client.publishQuest({ ...input })) },
      claimQuest: async questId => { await this.act(() => this.client.claimQuest(questId)) },
      deliverQuest: async (questId, summary) => { await this.act(() => this.client.deliverQuest(questId, summary)) },
      settleQuest: async (questId, verdict, reason) => { await this.act(() => this.client.settleQuest(questId, verdict, reason)) },
      cancelQuest: async questId => { await this.act(() => this.client.cancelQuest(questId)) },
      buyListing: async listingId => { await this.act(() => this.client.buyListing(listingId)) },
      createCraft: async input => { await this.act(() => this.client.createCraft(input)) },
      fundCraft: async craftId => { await this.act(() => this.client.fundCraft(craftId)) },
      advanceCraft: async craftId => { await this.act(() => this.client.advanceCraft(craftId)) },
      reviewCraft: async craftId => { await this.act(() => this.client.reviewCraft(craftId)) },
      saveAllowance: async input => { await this.act(() => this.client.saveAllowance(input)) },
      savePolicy: async input => { await this.act(() => this.client.savePolicy(input)) },
    }
  }

  /**
   * Load the current tab, dropping a stale response.
   */
  private async load(): Promise<void> {
    // 没有执行主体时不发请求：这一页只等身份，不该显示成越权错误。
    // Without an acting subject no request is sent: the screen waits for an identity instead of
    // showing a cross-subject refusal it never made.
    if (this.snapshot.subject === undefined) {
      this.publish({ status: 'ready', errorCode: '' })
      return
    }
    const sequence = ++this.sequence
    this.publish({ status: 'loading', errorCode: '' })
    try {
      const patch = await this.fetchTab()
      if (sequence !== this.sequence) return
      this.publish({ ...patch, status: 'ready', errorCode: '' })
    } catch (error: unknown) {
      if (sequence !== this.sequence) return
      this.publish({ status: 'error', errorCode: codeOf(error) })
    }
  }

  /**
   * Run one action, then reload the tab.
   * @param run - the action.
   */
  private async act(run: () => Promise<unknown>): Promise<void> {
    try {
      await run()
      this.publish({ notice: { ok: true, code: '' } })
    } catch (error: unknown) {
      this.publish({ notice: { ok: false, code: codeOf(error) } })
      return
    }
    await this.load()
  }

  /**
   * Read the data the current tab needs.
   * @returns the snapshot patch.
   */
  private async fetchTab(): Promise<Partial<PanelSnapshot>> {
    switch (this.snapshot.tab) {
      case 'home': return { overview: await this.client.overview() }
      case 'quests': return { quests: await this.client.quests('open') }
      case 'market': return { market: await this.client.market() }
      case 'craft': return {
        crafts: await this.client.crafts(), licenses: await this.client.inventory(),
      }
      case 'wallet': return { wallet: await this.client.wallet(), licenses: await this.client.inventory() }
      case 'policy': return { policy: await this.client.policy() }
      // 全生态只读视图自己取数（不需要主体），切换页签时不需要预取。
      // The whole-economy read-only view fetches on its own (no subject), so switching needs no prefetch.
      case 'god': return {}
    }
  }

  /**
   * Publish one patch and notify listeners.
   * @param patch - the fields that changed.
   */
  private publish(patch: Partial<PanelSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch }
    for (const listener of this.listeners) listener()
  }
}
