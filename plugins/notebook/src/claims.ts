/**
 * Claiming a legacy profession box to a person: the one sanctioned way a card
 * written before people ownership changes hands.
 *
 * Nothing here is automatic. The move is requested by a human who names the
 * person, because only a human knows which person wrote those cards. The whole
 * move runs inside the caller's single storage write, so a refused claim leaves
 * the legacy box exactly as it was, and a completed claim leaves nothing behind
 * under the old owner.
 *
 * 把一只历史职业盒认领到一个人：归属跟人之前写下的卡片，唯一合法的易手途径。
 *
 * 这里没有一步是自动的。搬迁由点名了那个人的"人"发起，因为只有人知道那些卡片是谁写的。整个
 * 搬迁在调用方的单次存储写入内完成，因此被拒的认领把历史盒原样留着，完成的认领不会在旧归属
 * 名下留下任何东西。
 *
 * @module @veren/notebook/claims
 */

import { NotebookError, noteKey } from './notes.ts'
import { linkKey } from './graph.ts'
import type { NotebookTable } from './storage.ts'
import type { LedgerRecord, LinkRecord, NoteRecord } from './types.ts'

/** The three tables one box lives in. 一只盒所在的三张表。 */
export interface BoxTables {
  readonly notes: NotebookTable<NoteRecord>
  readonly links: NotebookTable<LinkRecord>
  readonly ledger: NotebookTable<LedgerRecord>
}

/**
 * Move every card of one legacy box to one person, refusing a merge that would
 * collide on a title.
 *
 * Titles are a person's link addresses and are unique inside a box, so a legacy
 * box that shares a title with the target person's box cannot be merged without
 * dropping one card. The claim is refused whole instead of dropping anything:
 * the refusal names the colliding titles so a human can resolve them.
 *
 * 把一只历史盒的每张卡搬到一个人名下；会撞标题的合并被拒绝。
 *
 * 标题是一个人的链接地址、在盒内唯一，因此与目标人的盒共享标题的历史盒无法在不丢卡的前提下
 * 合并。于是整次认领被拒绝而不是丢掉任何东西：拒绝文案点名撞车的标题，让人来裁决。
 * @param tables - the box tables, inside the caller's storage write. 盒的三张表，处于调用方的存储写入内。
 * @param from - the legacy owner to drain. 待搬空的历史归属。
 * @param to - the target `person:<id>` owner ref. 目标的 `person:<id>` 归属引用。
 * @returns how many cards moved. 搬走的卡片数。
 * @throws NotebookError `notebook/claim-target-conflict` when both boxes hold a
 *   card with the same title. 两只盒都持有同标题卡时抛 `notebook/claim-target-conflict`。
 */
export async function claimLegacyBox(tables: BoxTables, from: string, to: string): Promise<number> {
  const cards = tables.notes.all().filter(record => record.owner === from)
  requireNoTitleCollision(tables.notes, cards, to)
  for (const card of cards) await moveCard(tables, from, to, card)
  await moveLinks(tables.links, from, to)
  await moveLedger(tables.ledger, from, to)
  return cards.length
}

/**
 * Refuse the claim when the target box already uses one of the moving titles.
 * @param notes - the notes table.
 * @param cards - the legacy cards about to move.
 * @param to - the target owner ref.
 * @throws NotebookError `notebook/claim-target-conflict` naming every collision.
 */
function requireNoTitleCollision(
  notes: NotebookTable<NoteRecord>,
  cards: readonly NoteRecord[],
  to: string,
): void {
  const taken = new Set(
    notes.all().filter(record => record.owner === to).map(record => record.title),
  )
  const collisions = cards.filter(card => taken.has(card.title)).map(card => card.title)
  if (collisions.length === 0) return
  throw new NotebookError(
    'notebook/claim-target-conflict',
    `this box cannot be claimed yet: the target person already has cards titled ${collisions.map(title => JSON.stringify(title)).join(', ')}; `
      + 'rename those titles on one side, then claim again.',
  )
}

/**
 * Move one card: the row under the new owner's key, then the old row removed.
 * @param tables - the box tables.
 * @param from - the legacy owner.
 * @param to - the target owner ref.
 * @param card - the card being moved.
 */
async function moveCard(tables: BoxTables, from: string, to: string, card: NoteRecord): Promise<void> {
  await tables.notes.put(noteKey(to, card.id), { ...card, owner: to })
  await tables.notes.del(noteKey(from, card.id))
}

/**
 * Re-key every derived link row of the moved cards. The cache is rebuilt from
 * the bodies it mirrors, so re-keying (not re-deriving) keeps the "cache equals
 * a full scan" property the write path maintains.
 * @param links - the links cache table.
 * @param from - the legacy owner.
 * @param to - the target owner ref.
 */
async function moveLinks(links: NotebookTable<LinkRecord>, from: string, to: string): Promise<void> {
  const rows = links.all().filter(row => row.owner === from)
  for (const row of rows) {
    await links.put(linkKey(to, row.sourceId, row.targetTitle), { ...row, owner: to })
    await links.del(linkKey(from, row.sourceId, row.targetTitle))
  }
}

/**
 * Re-key the append-only ledger rows of the moved box. The rows keep their
 * timestamps and actions, so the box's breathing rates survive the move as the
 * same history under a new owner.
 * @param ledger - the ledger table.
 * @param from - the legacy owner.
 * @param to - the target owner ref.
 */
async function moveLedger(ledger: NotebookTable<LedgerRecord>, from: string, to: string): Promise<void> {
  const rows = ledger.all().filter(row => row.owner === from)
  for (const row of rows) {
    await ledger.put(row.key, { ...row, owner: to })
  }
}
