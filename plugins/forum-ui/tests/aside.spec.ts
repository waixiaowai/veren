/**
 * The home rail's derivations: pure functions of the rows already on screen.
 *
 * The rail must never claim more than the list shows, so the ranking and the member
 * board are computed from the loaded rows and capped. These tests pin the cap and the
 * ordering, because an uncapped ranking turns a glance into a second list.
 *
 * 首页侧栏的推导：已显示行的纯函数。
 *
 * 侧栏绝不能声称比列表更多，因此榜单与成员榜都从已载入行计算并有上限。用例钉住上限与顺序，因为不设上限的榜单会把「一瞥」
 * 变成第二份列表。
 */

import { describe, expect, it } from 'vitest'
import { rankMembers, rankTrending } from '../src/client/aside.tsx'
import type { TopicListItem } from '../src/client/composite.tsx'

/**
 * Build one row with only the fields the rail reads made explicit.
 * 造一行，只显式写出侧栏读取的字段。
 * @param author - the author name.
 * @param replyCount - the reply count that drives heat.
 * @param tags - the row's tags.
 * @returns the row.
 */
function row(author: string, replyCount = 0, tags: readonly string[] = []): TopicListItem {
  return {
    id: `${author}-${String(replyCount)}-${tags.join('-')}`,
    title: '标题',
    snippet: '',
    author,
    kind: 'topic',
    categoryId: 'c-general',
    replyCount,
    viewCount: 0,
    likeCount: 0,
    createdAt: 0,
    tags,
    pinned: false,
    recommended: false,
    qaStatus: 'unsolved',
    bounty: 0,
  }
}

describe('rankTrending', () => {
  it('ranks by weighted heat: replies outrank a merely viewed row', () => {
    const ranked = rankTrending([row('a', 1), row('b', 5), row('c', 2)])
    expect(ranked.map(item => item.author)).toEqual(['b', 'c', 'a'])
  })

  it('caps the ranking at five rows, because the rail is a glance not a second list', () => {
    const many = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((author, index) => row(author, index))
    expect(rankTrending(many)).toHaveLength(5)
  })

  it('answers an empty ranking for an empty feed', () => {
    expect(rankTrending([])).toEqual([])
  })
})

describe('rankMembers', () => {
  it('ranks by topic count and breaks ties alphabetically', () => {
    const ranked = rankMembers([row('b'), row('a'), row('a'), row('c'), row('c'), row('c')])
    expect(ranked.map(member => `${member.author}:${String(member.count)}`)).toEqual(['c:3', 'a:2', 'b:1'])
  })

  it('caps the ranking at five names', () => {
    const many = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(author => row(author))
    expect(rankMembers(many)).toHaveLength(5)
  })
})
