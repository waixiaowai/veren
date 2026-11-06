/**
 * The entity layer is a contract with the data dictionary, so these tests check
 * it the way a reader would: every table data.md names exists, the idempotency
 * uniques are really declared, and the state columns carry their fixed numeric
 * meaning instead of a free-form string.
 *
 * 实体层是与数据字典的契约，因此这些用例像读者那样检查它：data.md 点名的每张表都存在、幂等唯一约束
 * 真的被声明、状态列携带固定的数字含义而不是自由字符串。
 */

import { describe, expect, it } from 'vitest'
import { FORUM_ENTITIES, FORUM_TABLES } from '../src/index.ts'

/**
 * Read one entity's declared unique constraints.
 * @param name - the entity name.
 * @returns the declared uniques as sorted column lists.
 */
function uniquesOf(name: string): readonly string[] {
  const schema = FORUM_ENTITIES.find(candidate => candidate.name === name)
  if (schema === undefined) throw new Error(`entity ${name} missing`)
  const uniques = schema.options.uniques ?? schema.options.indices ?? []
  return uniques
    .filter(index => index.unique === true)
    .map(index => [...index.columns].sort().join(','))
}

describe('table coverage', () => {
  it('declares every table the data dictionary names', () => {
    const expected = [
      'members', 'roles', 'permissions', 'role_permissions', 'member_roles',
      'categories', 'topics', 'articles', 'comments', 'votes', 'vote_options',
      'vote_records', 'attachments', 'attachment_downloads', 'tags', 'topic_tags',
      'likes', 'favorites', 'follows', 'feeds', 'check_ins',
      'tasks', 'task_progress', 'task_logs', 'badges', 'member_badges', 'levels',
      'score_logs', 'exp_logs',
      'messages', 'reports', 'forbidden_words', 'operate_logs', 'email_logs',
      'sys_configs', 'dict_types', 'dicts', 'links', 'migrations', 'search_documents',
    ].sort()
    expect(FORUM_TABLES).toEqual(expected)
  })

  it('never declares a credential table, because auth-core owns those', () => {
    for (const owned of ['user', 'users', 'account', 'accounts', 'session', 'sessions', 'verification']) {
      expect(FORUM_TABLES).not.toContain(owned)
    }
  })

  it('gives every entity a stable name and a portable table name', () => {
    for (const schema of FORUM_ENTITIES) {
      expect(schema.name).toMatch(/^[A-Z][A-Za-z]+$/u)
      expect(schema.tableName).toMatch(/^[a-z][a-z_]+$/u)
    }
  })

  it('uses unique entity and table names', () => {
    expect(new Set(FORUM_ENTITIES.map(schema => schema.name)).size).toBe(FORUM_ENTITIES.length)
    expect(new Set(FORUM_TABLES).size).toBe(FORUM_TABLES.length)
  })
})

describe('idempotency constraints (architecture key decision 4)', () => {
  it('lets a member like, favorite and follow a subject only once', () => {
    expect(uniquesOf('Like')).toContain('entity_id,entity_type,member_id')
    expect(uniquesOf('Favorite')).toContain('entity_id,entity_type,member_id')
    expect(uniquesOf('Follow')).toContain('follower_id,target_id')
  })

  it('keys task progress by member, period and task', () => {
    expect(uniquesOf('TaskProgress')).toContain('member_id,period_key,task_id')
  })

  it('keys completion records by member, period, task and ordinal', () => {
    expect(uniquesOf('TaskLog')).toContain('finish_no,member_id,period_key,task_id')
  })

  it('records an experience entry once per source', () => {
    expect(uniquesOf('ExpLog')).toContain('member_id,source_id,source_type')
  })

  it('records an attachment purchase once per member', () => {
    expect(uniquesOf('AttachmentDownload')).toContain('attachment_id,member_id')
  })

  it('allows one ballot per member per vote', () => {
    expect(uniquesOf('VoteRecord')).toContain('member_id,vote_id')
  })

  it('grants a badge to a member only once', () => {
    expect(uniquesOf('MemberBadge')).toContain('badge_id,member_id')
  })

  it('keeps one check-in row per member', () => {
    expect(uniquesOf('CheckIn')).toContain('member_id')
  })

  it('allows one entry per item in a feed', () => {
    expect(uniquesOf('Feed')).toContain('data_id,data_type,member_id')
  })
})

describe('state columns', () => {
  it('stores topic status as the fixed numeric codes the design reads', () => {
    const topic = FORUM_ENTITIES.find(schema => schema.name === 'Topic')
    const status = topic?.options.columns.status
    expect(status?.type).toBe('smallint')
    expect(status?.comment).toContain('0 已发布')
    expect(status?.comment).toContain('2 待审核')
  })

  it('stores report status as pending, confirmed, rejected', () => {
    const report = FORUM_ENTITIES.find(schema => schema.name === 'Report')
    const status = report?.options.columns.audit_status
    expect(status?.comment).toContain('0 待处理')
    expect(status?.comment).toContain('2 已驳回')
  })
})

describe('timestamps', () => {
  it('stores every time as epoch-millisecond integers, never as a database datetime', () => {
    for (const schema of FORUM_ENTITIES) {
      for (const [column, options] of Object.entries(schema.options.columns)) {
        if (!column.endsWith('_time') && column !== 'birthday') continue
        expect(['bigint', 'integer'], `${schema.name}.${column}`).toContain(options?.type)
      }
    }
  })
})
