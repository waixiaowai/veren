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
