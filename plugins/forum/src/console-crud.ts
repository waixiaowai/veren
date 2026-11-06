/**
 * The console's simple resources: categories, links and forbidden words.
 *
 * These three share one shape — a table, a list, and the actions `dashboard.<resource>.update`
 * guards: create, edit, delete, sort. They differ only in which columns exist, so one module serves
 * all three and the permission rules already distinguish the codes.
 *
 * Two rules are shared and worth stating once:
 *   · an update names the row and the columns it changes, and refuses a column the table does not
 *     have — otherwise a typo in a field name would silently write nothing;
 *   · a delete refuses a row that other rows point at through a parent column, because a category
 *     with children that vanish from the tree is worse than a refusal.
 *
 * 运营台的简单资源：节点、友链、违禁词。
 *
 * 三者同形——一张表、一个列表、以及 `dashboard.<resource>.update` 所守的动作：创建、编辑、删除、排序。它们只差在
 * 有哪些列，因此一个模块服务三者，而权限码早已把三者区分开。
 *
 * 两条共用规则值得说一次：
 *   · 一次更新指名行与它修改的列，并拒绝表里没有的列——否则字段名打错会静默地什么都不写；
 *   · 删除拒绝那些被其他行通过父列指向的行，因为一个子节点从树里消失的节点比一次拒绝更糟。
 *
 * @module @veren/forum/console-crud
 */

import type { DataSource } from '@veren/orm'
import { domainError } from '@veren/forum-domain'

/** One simple console resource. 一个简单的运营台资源。 */
export interface CrudResource {
  /** The URL segment `/api/admin/<segment>/`. `/api/admin/<segment>/` 的路径段。 */
  readonly segment: string
  /** The entity name the ORM knows it by. ORM 认识它的实体名。 */
  readonly entity: string
  /** The columns a caller may write. 调用方可以写入的列。 */
  readonly writable: readonly string[]
}

/** The three resources this module serves. 本模块服务的三个资源。 */
export const CRUD_RESOURCES: readonly CrudResource[] = [
  { segment: 'category', entity: 'Category', writable: ['parent_id', 'type', 'name', 'logo', 'description', 'sort_no', 'status'] },
  { segment: 'link', entity: 'Link', writable: ['url', 'title', 'summary', 'sort_no', 'status'] },
  { segment: 'forbidden-word', entity: 'ForbiddenWord', writable: ['type', 'word'] },
]

/**
 * Find one resource by its URL segment.
 * @param segment - the segment.
 * @returns the resource, or `undefined`.
 */
function resourceOf(segment: string): CrudResource | undefined {
  return CRUD_RESOURCES.find(candidate => candidate.segment === segment)
}

/**
 * Keep only the columns the resource declares, refusing any it does not.
 *
 * Silently dropping an unknown column would make a typo look like a successful update; naming it is
 * what lets the caller find the mistake.
 * 只保留资源声明过的列，并拒绝其余。
 *
 * 静默丢弃未知列会让一次字段名打错看起来像更新成功；把它说出来，调用方才能找到错误。
 * @param resource - the resource.
 * @param patch - what the caller asked to write.
 * @returns the columns to write.
 */
function writablePatch(resource: CrudResource, patch: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const unknown = Object.keys(patch).filter(key => !resource.writable.includes(key))
  if (unknown.length > 0) throw domainError(`不支持的字段：${unknown.join('、')}`)
  if (Object.keys(patch).length === 0) throw domainError('没有要写入的字段')
  return { ...patch }
}

/**
 * Read one page of a simple resource.
 * @param source - the data source, or `undefined`.
 * @param segment - the resource segment.
 * @param skip - rows to skip.
 * @param take - rows to return.
 * @returns the rows.
 */
export async function readCrudRows(
  source: DataSource | undefined,
  segment: string,
  skip: number,
  take: number,
): Promise<readonly unknown[]> {
  const resource = resourceOf(segment)
  const manager = source?.manager
  if (resource === undefined || manager === undefined) return []
  return await manager.find(resource.entity, { skip, take, order: { sort_no: 'ASC' } as never }) as readonly unknown[]
}

/**
 * Create, edit or delete one row of a simple resource.
 * 创建、编辑或删除简单资源的一行。
 * @param source - the data source, or `undefined`.
 * @param segment - the resource segment.
 * @param action - `create`, `update` or `delete`.
 * @param id - the row id; ignored by `create`, required by the others.
 * @param patch - the columns to write.
 * @returns what changed.
 */
export async function writeCrudRow(
  source: DataSource | undefined,
  segment: string,
  action: string,
  id: string,
  patch: Readonly<Record<string, unknown>>,
): Promise<unknown> {
  const resource = resourceOf(segment)
  if (resource === undefined) throw domainError('未知的运营资源')
  const manager = source?.manager
  if (manager === undefined) throw domainError('站点尚未连接数据库')

  if (action === 'create') {
    const columns = writablePatch(resource, patch)
    await manager.insert(resource.entity, columns as never)
    return { resource: segment, action, columns: Object.keys(columns) }
  }
  if (action !== 'update' && action !== 'delete') throw domainError('未知的操作，只能是 create、update 或 delete')
  if (id === '') throw domainError('编号不能为空')
  const row = await manager.findOne(resource.entity, { where: { id } as never }) as { id?: unknown } | undefined
  // 先确认行存在：对不存在的编号「写入零行成功」无法与「操作生效」区分。
  // Confirm the row exists first: "wrote zero rows successfully" cannot be told apart from "the
  // action took effect" for an id that names nothing.
  if (row === undefined || row === null) throw domainError('记录不存在')

  if (action === 'delete') return await deleteCrudRow(manager, resource, id)

  const columns = writablePatch(resource, patch)
  await manager.update(resource.entity, { id } as never, columns as never)
  return { resource: segment, action, id, columns: Object.keys(columns) }
}

/**
 * Delete one row, refusing the cases a delete would silently damage.
 * 删除一行，并拒绝那些会让删除静默造成损坏的情形。
 * @param manager - the entity manager.
 * @param resource - the resource.
 * @param id - the row id.
 * @returns what changed.
 */
async function deleteCrudRow(
  manager: NonNullable<DataSource["manager"]>,
  resource: CrudResource,
  id: string,
): Promise<unknown> {
  // 节点有子节点时拒绝删除：一个子节点从树里消失的节点，比一次拒绝更糟。
  // Refuse to delete a category that has children: a category whose children vanish from the tree
  // is worse than a refusal.
  if (resource.segment === 'category') {
    const children = await manager.find(resource.entity, { where: { parent_id: id } as never }) as readonly unknown[]
    if (children.length > 0) throw domainError(`该节点下还有 ${String(children.length)} 个子节点`)
  }
  await manager.delete(resource.entity, { id } as never)
  return { resource: resource.segment, action: "delete", id }
}
