/**
 * The panel's authoritative calendar source.
 *
 * One source serves the whole page: it reads `/postiz/api/calendar` and publishes
 * a snapshot whose identity only changes when a fact does, so components re-render
 * on real change and not on every render pass. Reads are shared — a commit that
 * mounts several consumers still issues one call — and a read whose subscription
 * went away is discarded by epoch, so a closed panel cannot publish over a live one.
 *
 * 面板的权威日历源。一个源服务整个页面：它读 `/postiz/api/calendar`，并发布一份「事实未变则引用
 * 不变」的快照，因此组件只在真正变化时重渲染。读取会共享：同一个提交里挂载多个消费者也只发一次
 * 调用；订阅已消失后才返回的读取按 epoch 丢弃，关闭的面板不会覆盖活着的面板。
 *
 * @module @veren/postiz-ui/client/catalog
 */

import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
import type { ApiFailure, ApiResult, CalendarView } from './types.ts'

/** What the panel renders from one read. 面板从一次读取渲染的内容。 */
export interface CalendarSnapshot {
  /** The last successful read, or `undefined` before one. 上次成功的读取，读取前为 undefined。 */
  readonly view: CalendarView | undefined
  /** Read state; a refresh republishes `loading` over the previous view. 读取状态；刷新会覆盖上次视图。 */
  readonly status: 'loading' | 'ready' | 'error'
  /** Whether a read has ever succeeded. 是否曾经读取成功过。 */
  readonly settled: boolean
  /** Why the last read failed, when it did. 上次读取失败的原因。 */
  readonly failure: ApiFailure | undefined
}

/** What the source reads. 源读取的东西。 */
export interface CalendarCatalogDeps {
  /** Read the whole calendar view once. 读一次整份日历视图。 */
  readonly list: () => Promise<ApiResult<CalendarView>>
}

/** The observable plus the manual refresh a failure offers. 可观察对象，以及失败时提供的重试。 */
export interface CalendarCatalog {
  /** Observable snapshot consumed through an injected hook. 经注入钩子消费的快照。 */
  readonly source: HostObservable<CalendarSnapshot>
  /** Re-read the calendar, for the retry affordance and after every write. 重读日历，供重试与写入后使用。 */
  readonly refresh: () => void
}

/** 源的可变内部状态。The source's mutable state. */
interface CatalogState {
  snapshot: CalendarSnapshot
  epoch: number
  inflight: Promise<void> | undefined
  readonly registry: Set<() => void>
}

/**
 * The initial snapshot: loading, nothing read yet.
 * @returns a fresh snapshot, so a reset never shares an object with a previous life.
 */
function initialSnapshot(): CalendarSnapshot {
  return { view: undefined, status: 'loading', settled: false, failure: undefined }
}

/**
 * Broadcast one snapshot change to every listener.
 * @param state - the source's state.
 * @param next - the fields that changed.
 * @returns nothing.
 */
function publishSnapshot(state: CatalogState, next: Partial<CalendarSnapshot>): void {
  state.snapshot = { ...state.snapshot, ...next }
  for (const listener of [...state.registry]) listener()
}

/**
 * Read once: concurrent reads coalesce, and a read whose epoch moved on is discarded.
 * @param deps - the read to perform.
 * @param state - the source's state.
 * @returns the in-flight read.
 */
function readCalendar(deps: CalendarCatalogDeps, state: CatalogState): Promise<void> {
  if (state.inflight !== undefined) return state.inflight
  const mine = state.epoch
  publishSnapshot(state, { status: 'loading' })
  state.inflight = deps.list().then(
    result => { if (mine === state.epoch) publishSuccess(state, result) },
    () => { if (mine === state.epoch) publishSnapshot(state, { status: 'error', failure: undefined }) },
  ).finally(() => { if (mine === state.epoch) state.inflight = undefined })
  return state.inflight
}

/**
 * Publish one settled read.
 * @param state - the source's state.
 * @param result - what the gateway answered.
 * @returns nothing.
 */
function publishSuccess(state: CatalogState, result: ApiResult<CalendarView>): void {
  if (result.ok) publishSnapshot(state, { view: result.value, status: 'ready', settled: true, failure: undefined })
  else publishSnapshot(state, { status: 'error', failure: result.error })
}

/**
 * Unsubscribe: the last listener leaving resets the source so a later panel starts clean.
 * @param state - the source's state.
 * @param listener - the listener leaving.
 * @returns nothing.
 */
function unsubscribe(state: CatalogState, listener: () => void): void {
  state.registry.delete(listener)
  if (state.registry.size !== 0) return
  state.epoch += 1
  state.inflight = undefined
  state.snapshot = initialSnapshot()
}

/**
 * Build the calendar source over one gateway read.
 * @param deps - the read to perform.
 * @returns the observable and its manual refresh.
 */
export function createCalendarCatalog(deps: CalendarCatalogDeps): CalendarCatalog {
  const state: CatalogState = { snapshot: initialSnapshot(), epoch: 0, inflight: undefined, registry: new Set() }
  const subscribe = (listener: () => void): (() => void) => {
    state.registry.add(listener)
    if (state.registry.size === 1) void readCalendar(deps, state)
    return () => { unsubscribe(state, listener) }
  }
  return {
    source: { getSnapshot: () => state.snapshot, subscribe },
    refresh: () => { void readCalendar(deps, state) },
  }
}
