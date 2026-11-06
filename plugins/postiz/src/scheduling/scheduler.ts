/**
 * 排期编组（scheduling.md §2/§3/§4）：排期、改期、取消与重复链的作业推进。
 * 发布库是排期的唯一事实——本模块时刻读库、先终止旧作业再以同一作业号重建；
 * 登记失败不抛错，返回 workflowStarted=false 交补偿扫描兜底。
 * The scheduler (scheduling.md §2/§3/§4): schedule, reschedule, cancel and
 * the repeat chain's job advancement. The publishing store is the only
 * schedule fact — this module rereads the store, terminates the old job
 * first, then rebuilds with the same job id; a failed registration never
 * throws, it returns workflowStarted=false for the compensation sweep.
 * @module @veren/postiz/scheduling/scheduler
 */
import { DomainError } from '../domain/errors.ts'
import type { ScheduleRequest, ScheduleResult, WorkflowRegistry } from '../domain/inputs.ts'
import type { IllegalTransition, PostState } from '../domain/states.ts'
import { assertRescheduleAllowed } from '../domain/states.ts'
import { isAtOrBefore, normalizeUtcMoment } from '../domain/time.ts'
import type { PublishingStorage } from '../store/store.ts'
import type { PostRow } from '../store/rows.ts'

/** 调度器依赖 / the scheduler's dependencies */
export interface SchedulerFaces {
  readonly store: PublishingStorage
  readonly workflows: WorkflowRegistry
  /** 可注入时钟（"过去的时刻视作立即发布"也用它）/ the injectable clock (a past moment acts as publish-now) */
  readonly nowUtc: () => string
}

/** 作业号由内容根标识派生 / the job id derives from the content root */
export const workflowIdOf = (rootPostId: string): string => `post_${rootPostId}`

/**
 * 排期与改期的统一入口。语义：
 * - 缺省动作按 `update`（保守值）：只改时刻，状态与作业不动；
 * - `schedule` 要求未发布或显式重发；目标状态一律 QUEUE、失败原因清空；
 * - 时刻已过按立即发布处理（仍只产生一次投递）。
 * The unified schedule/reschedule entry. The default action is `update`
 * (conservative): only the moment moves, state and job untouched; `schedule`
 * requires an unpublished or explicitly republished root, targets QUEUE with
 * a cleared failure reason; a past moment acts as publish-now.
 */
export async function schedule(faces: SchedulerFaces, request: ScheduleRequest): Promise<ScheduleResult> {
  const root = findLiveRoot(faces, request.organizationId, request.rootPostId)
  const action = request.action ?? 'update'
  const illegal = judge(root, action, request.republish === true)
  if (illegal !== undefined) throw illegalError(illegal, root)
  const publishAt = normalizeUtcMoment(futureOrNow(faces.nowUtc(), request.publishAt))
  const state: PostState = action === 'schedule' ? 'QUEUE' : root.state
  await putRescheduledRoot(faces, root, publishAt, state)
  /** `update` 只改时刻：状态与作业一律不动作业（作业若正计时则继续有效）/
   * `update` only moves the moment: the state and the job stay untouched (a
   * running timer keeps waiting) */
  if (action === 'update') {
    return { publishAtUtc: publishAt, state, workflowId: workflowIdOf(request.rootPostId), workflowStarted: false }
  }
  const started = await restartJob(faces, request.rootPostId, publishAt)
  return { publishAtUtc: publishAt, state, workflowId: workflowIdOf(request.rootPostId), workflowStarted: started }
}

/** 取存活根（软删视为不存在 → 404；跨组织访问同一处理，不泄露存在性）/
 * finds the live root (soft-deleted = absent ⇒ 404; a cross-organization read answers the same way) */
function findLiveRoot(faces: SchedulerFaces, organizationId: string, rootPostId: string): PostRow {
  const found = faces.store.posts().find(
    (row) => row.id === rootPostId && row.organizationId === organizationId && row.deletedAt === undefined,
  )
  if (found === undefined) {
    throw new DomainError('POST_NOT_FOUND', { message: `内容 ${rootPostId} 不存在或不属于当前组织` })
  }
  return found
}

/** 非法转移判定 / the illegal-transition judgement */
function judge(root: PostRow, action: 'schedule' | 'update', republish: boolean): IllegalTransition | undefined {
  if (action === 'update') return undefined
  /** ERROR 的重新排期是合法链（states.md），视作显式重发许可 /
   * re-scheduling an ERROR root is the legal chain (states.md), counted as an explicit republish grant */
  return assertRescheduleAllowed(root.state, republish || root.state === 'ERROR')
}

/** 非法转移 → 结构化错误 / an illegal transition → the structured error */
function illegalError(illegal: IllegalTransition, root: PostRow): DomainError {
  if (illegal === 'ALREADY_PUBLISHED') {
    return new DomainError('ALREADY_PUBLISHED', { message: `内容 ${root.id} 已发布于 ${root.publishAtUtc}，如需再次发布请选择重发` })
  }
  return new DomainError('VALIDATION_FAILED', { message: '这项转移不被状态机允许' })
}

/** 晚于现在的时刻原样；过去改为现在（立即发布语义）/ keeps a future moment; rewrites a past one to now */
function futureOrNow(nowUtc: string, requested: string): string {
  const normalized = normalizeUtcMoment(requested)
  return isAtOrBefore(nowUtc, normalized) ? normalized : normalizeUtcMoment(nowUtc)
}

/**
 * 写改期后的根行：换状态、清失败原因；重复链锚点字段落库时生成、改期只动
 * `publishAtUtc` 不动锚点（scheduling.md 规则 3）。
 * Writes the rescheduled root row: the state moves and the failure reason
 * clears; the repeat anchor was minted at submission and a reschedule only
 * touches `publishAtUtc`, never the anchor (scheduling.md rule 3).
 */
function putRescheduledRoot(faces: SchedulerFaces, root: PostRow, publishAt: string, state: PostState): Promise<void> {
  const updated: PostRow = { ...root, publishAtUtc: publishAt, state, error: state === 'QUEUE' ? undefined : root.error }
  return faces.store.putPost(updated)
}

/**
 * 先终止旧作业再以同一作业号重建（顺序不可反——两条作业并行等待即重复投递）。
 * Terminates the old job first, then rebuilds with the same id (the order is
 * not reversible — two waiting jobs mean a duplicate delivery).
 */
async function restartJob(faces: SchedulerFaces, rootPostId: string, publishAt: string): Promise<boolean> {
  await faces.workflows.terminateByPostId(rootPostId)
  return await faces.workflows.start(rootPostId, publishAt)
}

/**
 * 重复链推进：以"间隔 − 上次发布耗时"安排下一次作业（间隔减上次耗时的规则，
 * 避免因排期提前而堆叠）；间隔=0 或无间隔返回 undefined。
 * Advances the repeat chain: the next job waits `interval − the time the last
 * publish took` (the stack-avoidance rule); no interval returns undefined.
 */
export function nextRepeatWaitMs(root: PostRow, nowMs: number, intervalDays: number): number {
  const publishedAt = root.publishedAt ?? root.publishAtUtc
  const elapsed = nowMs - Date.parse(publishedAt)
  return Math.max(0, intervalDays * DAY_MS_VALUE - elapsed)
}

/** 一天的毫秒宽（本文件只此一处用到）/ the day's millisecond width (used only here) */
const DAY_MS_VALUE = 86_400_000
