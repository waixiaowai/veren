/**
 * 排期侧的时刻辅助：时隙建议 Faces 组装与调用（scheduling.md 能力 2 的入口）。
 * The scheduling side's moment helpers: the slot-suggestion faces' assembly
 * and invocation (the entry of scheduling.md ability 2).
 * @module @veren/postiz/scheduling/when
 */
import { suggestSlot } from './slots.ts'
import type { SlotInput, SlotSuggestion } from '../domain/inputs.ts'
import { utcNow } from '../domain/time.ts'
import type { PublishingStorage } from '../store/store.ts'

/** 时隙建议的 faces / the slot-suggestion faces */
export interface SlotFaces {
  readonly store: PublishingStorage
}

/**
 * 组装时隙输入：同组织的已排队/已发布时刻为占用底表；指定渠道取其时隙，
 * 省略则取全组织渠道时隙的并集（scheduling.md 能力 2 的 SlotQuery）。
 * Assembles the slot input: the queued/published moments of the org form the
 * taken set; a named channel contributes its own slots, otherwise the union
 * across the org's channels (SlotQuery's semantics).
 */
export function assembleSlotInput(faces: SlotFaces, integrationId: string | undefined, organizationId: string): SlotInput {
  const live = faces.store.posts().filter((row) => row.organizationId === organizationId && row.deletedAt === undefined)
  const taken = live.filter((row) => row.state === 'QUEUE' || row.state === 'PUBLISHED').map((row) => row.publishAtUtc)
  const integrations = faces.store.integrations()
    .filter((row) => row.organizationId === organizationId && row.deletedAt === undefined && row.state === 'ACTIVE')
    .filter((row) => integrationId === undefined || row.id === integrationId)
  const postingTimes = [...new Set(integrations.flatMap((row) => row.postingTimes))].sort((one, other) => one - other)
  return { postingTimes, takenMomentsUtc: taken, fromUtc: utcNow(), nowMs: Date.now() }
}

/**
 * 时隙建议的统一入口（工具绑定它）。
 * The unified slot-suggestion entry (a tool binds it).
 */
export function suggestSlotOf(faces: SlotFaces, integrationId: string | undefined, organizationId: string): SlotSuggestion {
  return suggestSlot(assembleSlotInput(faces, integrationId, organizationId))
}
