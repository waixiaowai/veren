/**
 * Shared fixtures for the runner specs: a full conversation+coordination
 * stack over memory seams, a memory run store, and a scripted turn engine.
 *
 * runner 规格的共享夹具：内存接缝上的完整会话+协调栈、内存运行存储，以及脚本化回合引擎。
 *
 * @module tests/helpers
 */

import { Context } from '@deepseek-ai/cordis'
import { ImParticipants, ImPeople } from '@veren/im'
import type { ImPersonStore } from '@veren/im'
import { ConvStorage, ConversationFacade, PostService, ReadService, RoomService } from '@veren/im-conversation'
import type { ConvTable, ConvTables } from '@veren/im-conversation'
import type { MessageRow, ReadRow, RoomMemberRow, RoomRow, CounterRow, ClientIdRow } from '@veren/im-conversation'
import { BudgetRing, CoordinationService, Watermarks } from '@veren/im-coordination'
import type { ImWakeRequest, WatermarkTable } from '@veren/im-coordination'
import { RunStore } from '../src/runs.ts'
import type { RunRow, RunEventRow, TurnTables } from '../src/runs.ts'
import { ActivityBoard } from '../src/activity.ts'
import type { TurnEngine } from '../src/runner.ts'
import { Runner } from '../src/runner.ts'

export const OWNER = 'human:owner'
export const ALICE = 'agent:alice'
export const BOB = 'agent:bob'

/** One map-backed table. */
/** 一只 Map 背书的表。 */
class MapTable<V> implements ConvTable<V> {
  constructor(private readonly rows: Map<string, V> = new Map()) {}
  get(key: string): V | undefined { return this.rows.get(key) }
  async put(key: string, value: V): Promise<void> { this.rows.set(key, value) }
  async delete(key: string): Promise<boolean> { return this.rows.delete(key) }
  entries(): IterableIterator<[string, V]> { return this.rows.entries() }
}

/** The in-memory conversation seam. */
/** 内存版会话接缝。 */
class MemoryTables implements ConvTables {
  readonly rooms: ConvTable<RoomRow> = new MapTable<RoomRow>()
  readonly room_members: ConvTable<RoomMemberRow> = new MapTable<RoomMemberRow>()
  readonly messages: ConvTable<MessageRow> = new MapTable<MessageRow>()
  readonly room_counters: ConvTable<CounterRow> = new MapTable<CounterRow>()
  readonly room_reads: ConvTable<ReadRow> = new MapTable<ReadRow>()
  readonly message_client_ids: ConvTable<ClientIdRow> = new MapTable<ClientIdRow>()
}

/** One in-memory watermark table. */
/** 一只内存水位表。 */
class MemoryWatermarks implements WatermarkTable {
  readonly rows = new Map<string, { agent_id: string; room_id: string; watermark: number; updated_at: number }>()
  get(key: string) { return this.rows.get(key) }
  async put(key: string, value: { agent_id: string; room_id: string; watermark: number; updated_at: number }): Promise<void> {
    this.rows.set(key, value)
  }
  async delete(key: string): Promise<boolean> { return this.rows.delete(key) }
  entries(): IterableIterator<[string, { agent_id: string; room_id: string; watermark: number; updated_at: number }]> {
    return this.rows.entries()
  }
}

/** Minimal in-memory people seam (the roster only reads it). */
/** 最小的人员接缝内存实现（名册只读取它）。 */
class PersonMemory implements ImPersonStore {
  readonly rows = new Map<string, never>()
  getPerson(id: string) { return this.rows.get(id) }
  people() { return [...this.rows.values()] }
  async putPerson(): Promise<void> {}
  async deletePerson(): Promise<void> {}
  getPersonAddress(): undefined { return undefined }
  personAddresses() { return [] }
  async putPersonAddress(): Promise<void> {}
  async deletePersonAddressesOf(): Promise<void> {}
  async deletePersonAddressesOfPerson(): Promise<void> {}
  getIntake(): undefined { return undefined }
  intakes() { return [] }
  async putIntake(): Promise<void> {}
  async deleteIntake(): Promise<void> {}
}

/** Memory run tables. */
/** 内存运行表。 */
class MemoryTurnTables implements TurnTables {
  readonly runRows = new Map<string, RunRow>()
  readonly eventRows = new Map<string, RunEventRow>()
  getRun(id: string) { return this.runRows.get(id) }
  runs() { return [...this.runRows.values()] }
  async putRun(row: RunRow): Promise<void> { this.runRows.set(row.id, row) }
  events() { return [...this.eventRows.values()] }
  async putEvent(row: RunEventRow): Promise<void> { this.eventRows.set(row.id, row) }
}

/**
 * One scripted engine: pops replies in order; an Error entry rejects the ask.
 * 一只脚本化引擎：按顺序弹出回复；Error 项让 ask 拒绝。
 */
export class ScriptedEngine implements TurnEngine {
  readonly prompts: string[] = []
  private script: Array<string | undefined | Error> = []
  readonly sessions = new Map<string, string>()

  ensure(agentId: string, roomId: string, workspacePath?: string): Promise<string> {
    const key = workspacePath === undefined
      ? `${agentId}\u0000${roomId}`
      : `${agentId}\u0000${roomId}\u0000${workspacePath}`
    const known = this.sessions.get(key) ?? 'session-fake'
    this.sessions.set(key, known)
    return Promise.resolve(known)
  }

  ask(request: { prompt: string }): Promise<string | undefined> {
    this.prompts.push(request.prompt)
    const next = this.script.shift()
    if (next instanceof Error) return Promise.reject(next)
    return Promise.resolve(next)
  }

  feed(...entries: Array<string | undefined | Error>): void {
    this.script = [...this.script, ...entries]
  }
}

/** One assembled runner stack over memory seams. */
/** 在内存接缝上组装好的一只 runner 栈。 */
export interface Stack {
  readonly ctx: Context
  readonly rooms: RoomService
  readonly conversation: ConversationFacade
  readonly post: PostService
  readonly coordination: CoordinationService
  readonly runs: RunStore
  readonly runner: Runner
  readonly engine: ScriptedEngine
  /** The live-activity board the runner feeds (the panel polls it in production). */
  /** 执行器喂养的实时活动板（生产上面板轮询它）。 */
  readonly activity: ActivityBoard
  readonly runMessages: () => MessageRowLike[]
  /**
   * Poke a watermark row directly, simulating the crash state where the mark
   * lags the posted reply. The service API itself refuses rewinds.
   * 直接改写水位行，模拟「标记落后于已发回复」的崩溃状态。服务 API 本身拒绝回退。
   */
  readonly setSeenDirectly: (agentId: string, roomId: string, sequence: number) => Promise<void>
}

type MessageRowLike = { body: string; author_id: string; sequence: number; kind: string }

/** Assemble one stack with a deterministic clock. */
/** 以定准时钟组装一只栈。 */
export function build(options: { budget?: number } = {}): Stack {
  let clock = 1_000
  let counter = 0
  const ctx = new Context()
  const store = new ConvStorage()
  store.attach(new MemoryTables())
  const people = new ImPeople({ store: new PersonMemory(), logger: { warn() {}, error() {} } })
  const participants = new ImParticipants({
    roster: [{ presetId: 'alice', name: '爱丽丝' }, { presetId: 'bob', name: '鲍勃' }],
    ownerName: 'Owner',
    people,
  })
  const rooms = new RoomService({ store, now: () => clock })
  const post = new PostService({ store, rooms, now: () => clock, newId: () => `msg-${++counter}` })
  const reads = new ReadService({ store, now: () => clock })
  const conversation = new ConversationFacade(rooms, post, reads)
  const watermarkTable = new MemoryWatermarks()
  const watermarks = new Watermarks(() => clock)
  watermarks.attach(watermarkTable)
  const coordination = new CoordinationService({
    conversation,
    participants,
    watermarks,
    budget: new BudgetRing(options.budget ?? 100, 60_000, () => clock),
  })
  const runs = new RunStore(() => clock)
  runs.attach(new MemoryTurnTables())
  const engine = new ScriptedEngine()
  const activity = new ActivityBoard(() => clock)
  const runner = new Runner({
    ctx,
    conversation,
    coordination,
    participants,
    runs,
    sessions: engine,
    activity,
    replyTimeoutMs: 5_000,
  })
  const runMessages = () => store.messages().map(row => ({
    body: row.body,
    author_id: row.author_id,
    sequence: row.sequence,
    kind: row.kind,
  }))
  return {
    ctx, rooms, conversation, post, coordination, runs, runner, engine, activity, runMessages,
    setSeenDirectly: async (agentId, roomId, sequence) => {
      await watermarkTable.put(`${agentId}\u0000${roomId}`, {
        agent_id: agentId, room_id: roomId, watermark: sequence, updated_at: clock,
      })
    },
  }
}

/** Drive one wake synchronously and wait for the run to settle. */
/** 同步驱动一次唤醒并等待运行落定。 */
export function wake(stack: Stack, request: ImWakeRequest): Promise<void> {
  return stack.runner.runOnce(request)
}

/** A convenience wake: the alice agent reacts to one room's trigger message. */
/** 便捷唤醒：alice 智能体对某房间的一条触发消息做出反应。 */
export function wakeAlice(stack: Stack, roomId: string, triggerMessageId: string): Promise<void> {
  return wake(stack, {
    agentParticipantId: ALICE,
    roomId,
    reason: 'message.new',
    triggerMessageId,
  })
}

/** Assemble a posted message for a wake request. */
/** 组装一条用于唤醒请求的已发消息。 */
export function postedBy(stack: Stack, roomId: string, authorId: string, body: string): Promise<{ id: string }> {
  return stack.post.post({ roomId, actorId: authorId, kind: 'text', body }).then(result => ({ id: result.message.id }))
}

export type { MessageRowLike }
