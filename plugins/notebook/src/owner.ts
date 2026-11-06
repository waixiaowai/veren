/**
 * The notebook's owner namespace. An owner is either a person
 * (`person:<personId>`) — the identity the data belongs to — or, for sessions
 * with no bound person, a compatibility view of the pinned profession
 * (`preset:<presetId>`). Legacy rows written as bare preset ids stay readable:
 * every read resolves a bare owner into its namespaced form before composing
 * the storage key.
 *
 * 记事本的归属命名空间。归属要么是人（`person:<personId>`）——数据真正属于的身份——
 * 要么是未绑人会话钉住职业的兼容视图（`preset:<presetId>`）。以裸 preset id 落盘的
 * 历史行保持可读：每次读取都先把裸归属解析成命名空间形式，再去拼存储键。
 *
 * @module @veren/notebook/owner
 */

/** The person-owner namespace prefix. 人归属命名空间前缀。 */
export const PERSON_OWNER_PREFIX = 'person:'

/** The profession-owner namespace prefix. 职业归属命名空间前缀。 */
export const PRESET_OWNER_PREFIX = 'preset:'

/**
 * Whether one owner string is already namespaced. 一个归属串是否已带命名空间。
 * @param owner - The owner a caller named. 调用方给的归属。
 * @returns true when the owner carries an explicit namespace. 归属带显式命名空间时为 true。
 */
export function isNamespacedOwner(owner: string): boolean {
  return owner.startsWith(PERSON_OWNER_PREFIX) || owner.startsWith(PRESET_OWNER_PREFIX)
}

/**
 * Resolve one caller-named owner into its storage form. Bare values are legacy
 * preset ids and gain the `preset:` namespace; namespaced values pass through.
 * 把调用方给的归属解析成存储形式。裸值是历史 preset id，补上 `preset:` 前缀；
 * 已带命名空间的值原样通过。
 * @param owner - The owner a caller named. 调用方给的归属。
 * @returns the namespaced owner. 命名空间形式的归属。
 */
export function resolveOwner(owner: string): string {
  return isNamespacedOwner(owner) ? owner : `${PRESET_OWNER_PREFIX}${owner}`
}

/**
 * Read the identity segment of an owner: what sits after its namespace.
 * 读取归属的身份段：命名空间之后的部分。
 * @param owner - A namespaced owner. 带命名空间的归属。
 * @returns the identity segment. 身份段。
 */
export function ownerIdentity(owner: string): string {
  return owner.startsWith(PERSON_OWNER_PREFIX) ? owner.slice(PERSON_OWNER_PREFIX.length)
    : owner.startsWith(PRESET_OWNER_PREFIX) ? owner.slice(PRESET_OWNER_PREFIX.length)
    : owner
}

/**
 * The display label of one owner: people read a person's name, a profession's
 * id. 一个人归属的展示标签：人显示名字，职业显示 id。
 * @param owner - The namespaced owner. 命名空间归属。
 * @param personNameOf - Resolves a person id to its name, when known. 把人 id 解析成名字（可能未知）。
 * @returns the display label. 展示标签。
 */
export function ownerLabel(owner: string, personNameOf: (personId: string) => string | undefined): string {
  if (owner.startsWith(PERSON_OWNER_PREFIX)) {
    const id = ownerIdentity(owner);
    return personNameOf(id) ?? id;
  }
  return ownerIdentity(owner);
}
