/**
 * The console's topic actions: the routes the permission rules had been guarding nothing for.
 *
 * `@veren/forum-access` has carried `dashboard.topic.audit` / `.recommend` / `.sticky` / `.solve` /
 * `.delete` since early on, but no route implemented them — so a member with those codes could not
 * act, and the rules protected an empty set. These tests pin what each action writes.
 *
 * 运营台的话题动作：权限规则此前什么也没守住的那批路由。
 *
 * `@veren/forum-access` 一直带着 `dashboard.topic.audit`／`.recommend`／`.sticky`／`.solve`／`.delete`，
 * 但没有任何路由实现它们——于是持有这些权限码的成员无法操作，而规则保护的是一个空集。这些用例钉住每个动作写什么。
 */

import { describe, expect, it } from 'vitest'
import { CONSOLE_TOPIC_ACTIONS, applyTopicAction } from '../src/console-actions.ts'

/** One recorded update. 一次被记录的写入。 */
interface Write { readonly id: string, readonly patch: Record<string, unknown> }

/**
 * Build a data source whose manager records the write it receives.
 * @param found - whether the topic exists.
 * @returns the source and the writes it recorded.
 */
function recordingSource(found: boolean): { readonly source: never, readonly writes: Write[] } {
  const writes: Write[] = []
  const manager = {
    findOne: async () => (found ? { id: 't-1' } : undefined),
    update: async (_entity: string, where: { id: string }, patch: Record<string, unknown>) => {
      writes.push({ id: where.id, patch })
    },
  }
  return { source: { manager } as never, writes }
}

describe('console topic actions', () => {
  it('serves every action the permission rules name', () => {
    // 权限规则里出现的动作段必须都有实现，否则那些 coders 只是装饰。
    // Every action segment the permission rules name must have an implementation, otherwise the
    // codes are decoration.
    const segments = CONSOLE_TOPIC_ACTIONS.map(action => action.segment)
    expect(segments).toEqual(['audit', 'recommend', 'sticky', 'solve', 'delete', 'restore'])
  })

  it('writes the deleted status when deleting and the published status when restoring', () => {
    // 内容状态码：0 已发布、1 已删除。删除与恢复是这一对的反向动作。
    // Content status: 0 published, 1 deleted. Delete and restore are this pair in opposite
    // directions.
    return (async () => {
      const deleted = recordingSource(true)
      await applyTopicAction(deleted.source, 'delete', 't-1', true)
      expect(deleted.writes[0]?.patch).toEqual({ status: 1 })

      const restored = recordingSource(true)
      await applyTopicAction(restored.source, 'restore', 't-1', true)
      expect(restored.writes[0]?.patch).toEqual({ status: 0 })
    })()
  })

  it('writes the boolean column the action names', () => {
    return (async () => {
      for (const [segment, column, value] of [['recommend', 'recommend', true], ['sticky', 'sticky', true], ['solve', 'qa_status', 'solved']] as const) {
        const run = recordingSource(true)
        await applyTopicAction(run.source, segment, 't-1', true)
        expect(run.writes[0]?.patch, `${segment} writes ${column}`).toEqual({ [column]: value })
      }
    })()
  })

  it('refuses a topic that does not exist rather than reporting a write', () => {
    // 「成功写入零行」与「操作生效」在编号不存在时无法区分，因此必须拒绝。
    // "Wrote zero rows successfully" is indistinguishable from "the action took effect" when the
    // id names nothing, so it must refuse.
    return (async () => {
      const missing = recordingSource(false)
      await expect(applyTopicAction(missing.source, 'sticky', 't-missing', true)).rejects.toThrow()
      expect(missing.writes).toHaveLength(0)
    })()
  })

  it('refuses an unknown action rather than writing something arbitrary', () => {
    return (async () => {
      const run = recordingSource(true)
      await expect(applyTopicAction(run.source, 'promote-to-owner', 't-1', true)).rejects.toThrow()
      expect(run.writes).toHaveLength(0)
    })()
  })
})
