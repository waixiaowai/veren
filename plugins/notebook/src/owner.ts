/**
 * The notebook's owner namespace: who the data belongs to.
 *
 * A notebook is owned by a person — `person:<personId>`, the identity resolved
 * through the host's agent-person service. There is no second writable
 * namespace. Two legacy spellings stay readable and are never written again:
 * a bare preset id and `preset:<presetId>`, both of which the pre-person
 * contract stored when ownership fell back to the pinned profession. Legacy
 * rows are retained read-only: they are not deleted, not auto-claimed, and not
 * migrated, so a deployment upgrading past this change keeps every card it
 * ever wrote.
 *
 * 记事本的归属命名空间：数据属于谁。
 *
 * 记事本属于一个人——`person:<personId>`，该身份经宿主 agent-person 服务解析。不存在
 * 第二个可写命名空间。两种历史拼法保持可读、永不再写：裸 preset id 与 `preset:<presetId>`，
 * 都是"人优先"之前的契约在归属退回钉住职业时落盘的。历史行只读保留：不删除、不自动认领、
 * 不迁移，所以带着这批数据升级过的部署一张卡都不会丢。
 *
 * @module @veren/notebook/owner
 */

import type { NotebookTable } from './storage.ts'
import type { NoteRecord, OwnerView } from './types.ts'
/** The person-owner namespace prefix. 人归属命名空间前缀。 */
export const PERSON_OWNER_PREFIX = 'person:'

/**
 * The retired profession-owner namespace prefix. Readable for legacy rows, never
 * written: it names a capability, not an identity, so filing data under it lets
 * that data outlive its author and leak across everyone running the profession.
 * 已退役的职业归属命名空间前缀。历史行可读，永不写入：它命名的是能力而非身份，按它归档
 * 的数据会活得比作者更久，并在所有跑该职业的人之间串门。
 */
export const PRESET_OWNER_PREFIX = 'preset:'

/**
 * Whether one owner string names a person. 一个归属串是否指人。
 * @param owner - The owner a caller named. 调用方给的归属。
 * @returns true when the owner carries the person namespace. 归属带人命名空间时为 true。
 */
export function isPersonOwner(owner: string): boolean {
  return owner.startsWith(PERSON_OWNER_PREFIX)
}

/**
 * Whether one owner string is a legacy (read-only) ownership. 一个归属串是否为历史（只读）归属。
 *
 * Every non-person spelling is legacy: the pre-person contract wrote bare preset
 * ids first and `preset:<id>` later, so both must stay readable. Nothing else
 * may ever be written again, which makes "not a person" the complete test.
 * 一切非人拼法都是历史：人之前的契约先写裸 preset id、后写 `preset:<id>`，两种都必须保持
 * 可读。除此之外永不再写，因此"不是人"就是完整的判据。
 * @param owner - The owner a caller named. 调用方给的归属。
 * @returns true for a bare preset id or an explicit `preset:` owner. 裸 preset id 或显式 `preset:` 归属时为 true。
 */
export function isLegacyOwner(owner: string): boolean {
  return !isPersonOwner(owner)
}

/**
 * Read the identity segment of an owner: what sits after its namespace. 读取归属的身份段：命名空间之后的部分。
 * @param owner - A namespaced owner. 带命名空间的归属。
 * @returns the identity segment. 身份段。
 */
export function ownerIdentity(owner: string): string {
  return isPersonOwner(owner) ? owner.slice(PERSON_OWNER_PREFIX.length)
    : owner.startsWith(PRESET_OWNER_PREFIX) ? owner.slice(PRESET_OWNER_PREFIX.length)
    : owner
}

/**
 * The display label of one owner: people read a person's name, a legacy owner
 * its preserved spelling. 一个人归属的展示标签：人显示名字，历史归属显示保留的拼法。
 * @param owner - The owner. 归属。
 * @param personNameOf - Resolves a person id to its name, when known. 把人 id 解析成名字（可能未知）。
 * @returns the display label. 展示标签。
 */
export function ownerLabel(owner: string, personNameOf: (personId: string) => string | undefined): string {
  if (isPersonOwner(owner)) {
    const id = ownerIdentity(owner)
    return personNameOf(id) ?? id
  }
  return ownerIdentity(owner)
}

/**
 * List every box the deployment can show: one per known person, plus every
 * legacy profession box the notes still remember.
 *
 * Persons come first so a person who has written nothing yet still sees their
 * own empty box; legacy boxes are added from the data itself and never invented.
 * A person-owned box whose person no longer exists stays listed with
 * `declared: false` — the cards are still that person's and must not vanish.
 *
 * 列出部署能展示的全部盒：每个已知的人一只，加上笔记仍然记得的每只历史职业盒。
 *
 * 人排在前面，因此一张卡都没写过的人也看得到自己的空盒；历史盒只从数据本身补出，绝不
 * 凭空造。人已不存在的「人归属」盒以 `declared: false` 继续列出——卡片仍属于那个人，
 * 绝不能消失。
 * @param table - the notes table. 笔记表。
 * @param declaredPresets - preset ids the registry still declares, for legacy boxes. 名册仍声明的 preset id，供历史盒使用。
 * @param persons - every person the deployment knows. 部署知道的全部人。
 * @returns person boxes first, then legacy boxes, each sorted by id. 先人的盒、后历史盒，各自按 id 排序。
 */
export function ownersOf(
  table: NotebookTable<NoteRecord>,
  declaredPresets: readonly string[],
  persons: readonly { readonly id: string; readonly name: string }[],
): OwnerView[] {
  const { counts, latest } = boxActivity(table)
  const declaredSet = new Set(declaredPresets)
  const knownPersonIds = new Set(persons.map(person => person.id))
  const personBoxes = persons.map(person => personBox(person, counts, latest))
  const extra: OwnerView[] = []
  for (const [owner, noteCount] of counts) {
    // 已登册的人由名录给出；只补「人已不在」与全部历史盒。
    // Roster persons came from the roster above; add only gone persons and every legacy box.
    const legacy = isLegacyOwner(owner)
    if (!legacy && knownPersonIds.has(ownerIdentity(owner))) continue
    extra.push(rememberedBox(owner, noteCount, legacy, declaredSet, latest))
  }
  const byId = (left: OwnerView, right: OwnerView): number => left.id.localeCompare(right.id)
  return [...personBoxes.sort(byId), ...extra.sort(byId)]
}

/** 每个归属的卡片数与该盒最近一次更新时间（ISO-8601 可按时间直接比较）。
 * / Each owner's card count and its box's newest update (ISO-8601 compares chronologically). */
function boxActivity(table: NotebookTable<NoteRecord>): {
  readonly counts: Map<string, number>
  readonly latest: Map<string, string>
} {
  const counts = new Map<string, number>()
  const latest = new Map<string, string>()
  for (const record of table.all()) {
    counts.set(record.owner, (counts.get(record.owner) ?? 0) + 1)
    const seen = latest.get(record.owner)
    if (seen === undefined || record.updatedAt > seen) latest.set(record.owner, record.updatedAt)
  }
  return { counts, latest }
}

/** 名册里某个人的盒：空盒也列出。 / One roster person's box, listed even when empty. */
function personBox(
  person: { readonly id: string; readonly name: string },
  counts: Map<string, number>,
  latest: Map<string, string>,
): OwnerView {
  const id = `${PERSON_OWNER_PREFIX}${person.id}`
  return {
    id, kind: 'person', name: person.name, declared: true,
    noteCount: counts.get(id) ?? 0, lastActiveAt: latest.get(id) ?? '',
  }
}

/** 数据记得、名册没给出的盒：历史盒，「人已不在」的人盒。 / A box the data remembers but no roster lists: legacy, or a gone person's. */
function rememberedBox(
  owner: string,
  noteCount: number,
  legacy: boolean,
  declaredSet: ReadonlySet<string>,
  latest: Map<string, string>,
): OwnerView {
  return {
    id: owner,
    kind: legacy ? 'legacy' : 'person',
    declared: legacy ? declaredSet.has(ownerIdentity(owner)) : false,
    noteCount,
    lastActiveAt: latest.get(owner) ?? '',
  }
}
