/**
 * notify.md's acceptance table, one case per row: a channel that is on writes an
 * in-site message, a site-off/email-on notice sends only mail and logs it, both
 * off produces nothing, a second notice inside the throttle window is skipped, a
 * recipient without an address skips mail silently, a broken mail server writes a
 * failed log without disturbing the in-site message, and mark-all-read clears the
 * count.
 *
 * notify.md 的验收表，每行一个用例：渠道开启时写入站内信、站内信关邮件开时只发邮件并记录、两者都关什么都不产生、
 * 节流窗口内的第二条通知被跳过、无邮箱的收件人静默跳过邮件、邮件服务故障时写失败日志且不影响站内信、一键已读清零。
 */

import { describe, expect, it } from 'vitest'
import {
  asMemberId, DEFAULT_CONFIG, type ConfigService, type MessageType,
} from './support.ts'
import {
  absoluteLink, detailPathOf, markAllRead, messagePage, MESSAGE_PAGE_MAX, sendNotice, subjectOf,
  unreadCount,
  type MailDraft, type MailTransport, type MessageView, type NotifyDeps, type NotifyStore,
  type ThrottleStore,
} from '../src/index.ts'

const recipient = asMemberId('m1')

/**
 * A store double over plain arrays.
 * @param options - the recipient's address and whether the message insert should fail.
 * @returns the store plus its observable state.
 */
function storeOf(options: { email?: string | null; failInsert?: boolean } = {}) {
  const configured = options.email
  const messages: { recipientId: string; title: string; status: 'unread' | 'read' }[] = []
  const logs: { toEmail: string; status: 'sent' | 'failed'; errorMessage?: string | undefined }[] = []
  const store: NotifyStore = {
    insertMessage: async input => {
      if (options.failInsert === true) throw new Error('message table offline')
      messages.push({ recipientId: input.recipientId, title: input.title, status: 'unread' })
      return input.id
    },
    recipient: async () => ({ email: configured === undefined ? 'member@example.com' : configured }),
    logEmail: async input => { logs.push({ toEmail: input.toEmail, status: input.status, errorMessage: input.errorMessage }) },
    unreadCount: async () => messages.filter(item => item.status === 'unread').length,
    page: async (_memberId, _cursor, limit) => {
      const items: MessageView[] = messages.slice(0, limit).map((item, index) => ({
        id: `msg-${index}` as MessageView['id'],
        type: 'topic.comment' as MessageType,
        title: item.title,
        content: '',
        quote: '',
        status: item.status,
        createTime: 0,
      }))
      return { items, nextCursor: '', hasMore: false }
    },
    markAllRead: async () => {
      const before = messages.filter(item => item.status === 'unread').length
      for (const item of messages) item.status = 'read'
      return before
    },
  }
  return { store, messages, logs }
}

/**
 * A mail transport double that can be told to fail.
 * @param fail - whether sending throws.
 * @returns the transport plus its send log.
 */
function mailOf(fail = false) {
  const sent: MailDraft[] = []
  const mail: MailTransport = {
    send: async draft => {
      if (fail) throw new Error('smtp down')
      sent.push(draft)
    },
  }
  return { mail, sent }
}

/** A throttle double over a map. 基于 map 的节流替身。 */
function throttleOf(): ThrottleStore & { readonly marked: Map<string, number> } {
  const marked = new Map<string, number>()
  return {
    marked,
    lastNotifiedAt: async email => marked.get(email),
    markNotified: async (email, at) => { marked.set(email, at) },
  }
}

/**
 * Build the notification dependencies.
 * @param store - the notification store.
 * @param mail - the transport.
 * @param overrides - configuration overrides.
 * @param now - the clock.
 * @returns the dependencies.
 */
function depsOf(
  store: NotifyStore,
  mail: MailTransport,
  overrides: Partial<typeof DEFAULT_CONFIG> = {},
  now = 1_000_000,
): NotifyDeps {
  const snapshot = { ...DEFAULT_CONFIG, ...overrides }
  return {
    store,
    mail,
    now: () => now,
    mintId: () => 'msg-1' as NotifyDeps['mintId'] extends () => infer R ? R : never,
    baseUrl: () => 'https://bbs.example.com',
    siteTitle: async () => snapshot.site.title,
    detailsLabel: () => '查看详情',
    titleOf: (type: MessageType) => type,
  }
}

/**
 * Build a configuration service over the defaults.
 * @param overrides - configuration overrides.
 * @returns the service double.
 */
function configOf(overrides: Partial<typeof DEFAULT_CONFIG> = {}): ConfigService {
  const snapshot = { ...DEFAULT_CONFIG, ...overrides }
  return { snapshot: async () => snapshot } as unknown as ConfigService
}

describe('sendNotice (NT-1, NT-2, NT-3)', () => {
  it('writes an in-site message when the channel is on (NT-1)', async () => {
    const { store, messages } = storeOf()
    const outcome = await sendNotice(depsOf(store, mailOf().mail), throttleOf(), configOf(), {
      from: asMemberId('m2'), to: recipient, type: 'topic.comment', title: '有人评论了你的话题',
    })
    expect(outcome.inSite).toBe(true)
    expect(messages).toHaveLength(1)
  })

  it('sends only mail when the in-site channel is off (NT-2)', async () => {
    const { store, messages, logs } = storeOf()
    const { mail, sent } = mailOf()
    const outcome = await sendNotice(depsOf(store, mail), throttleOf(), configOf({
      notice: { ...DEFAULT_CONFIG.notice, 'topic.comment': { site: false, email: true } },
    }), { from: asMemberId('m2'), to: recipient, type: 'topic.comment', title: '有人评论了你的话题' })
    expect(outcome.inSite).toBe(false)
    expect(outcome.email).toBe('sent')
    expect(messages).toHaveLength(0)
    expect(sent).toHaveLength(1)
    expect(logs[0]?.status).toBe('sent')
  })

  it('produces nothing when both channels are off (NT-3)', async () => {
    const { store, messages, logs } = storeOf()
    const { mail, sent } = mailOf()
    const outcome = await sendNotice(depsOf(store, mail), throttleOf(), configOf({
      notice: { ...DEFAULT_CONFIG.notice, 'topic.comment': { site: false, email: false } },
    }), { from: null, to: recipient, type: 'topic.comment', title: 'x' })
    expect(outcome).toEqual({ inSite: false, email: 'switched-off' })
    expect(messages).toHaveLength(0)
    expect(sent).toHaveLength(0)
    expect(logs).toHaveLength(0)
  })
})

describe('throttle (NT-4)', () => {
  it('skips a second mail to the same address inside the window', async () => {
    const { store } = storeOf()
    const { mail, sent } = mailOf()
    const throttle = throttleOf()
    const deps = depsOf(store, mail, { emailNoticeIntervalSeconds: 60 })
    const config = configOf({ emailNoticeIntervalSeconds: 60 })
    await sendNotice(deps, throttle, config, { from: null, to: recipient, type: 'topic.comment', title: 'a' })
    const second = await sendNotice(deps, throttle, config, { from: null, to: recipient, type: 'topic.comment', title: 'b' })
    expect(sent).toHaveLength(1)
    expect(second.email).toBe('throttled')
  })

  it('throttles by address, so two accounts sharing a mailbox get one mail', async () => {
    const { store } = storeOf()
    const { mail, sent } = mailOf()
    const throttle = throttleOf()
    const deps = depsOf(store, mail)
    const config = configOf({ emailNoticeIntervalSeconds: 60 })
    await sendNotice(deps, throttle, config, { from: null, to: recipient, type: 'topic.comment', title: 'a' })
    const otherAccount = { ...deps, store: { ...store, recipient: async () => ({ email: 'MEMBER@example.com' }) } }
    await sendNotice(otherAccount, throttle, config, { from: null, to: asMemberId('m9'), type: 'topic.comment', title: 'b' })
    expect(sent).toHaveLength(1)
  })

  it('does not throttle when the interval is zero', async () => {
    const { store } = storeOf()
    const { mail, sent } = mailOf()
    const throttle = throttleOf()
    const deps = depsOf(store, mail)
    const config = configOf({ emailNoticeIntervalSeconds: 0 })
    await sendNotice(deps, throttle, config, { from: null, to: recipient, type: 'topic.comment', title: 'a' })
    await sendNotice(deps, throttle, config, { from: null, to: recipient, type: 'topic.comment', title: 'b' })
    expect(sent).toHaveLength(2)
  })
})

describe('failure isolation (NT-5, NT-6)', () => {
  it('skips mail for a recipient with no address, without a failure log (NT-5)', async () => {
    const { store, logs } = storeOf({ email: null })
    const { mail, sent } = mailOf()
    const outcome = await sendNotice(depsOf(store, mail), throttleOf(), configOf(), {
      from: null, to: recipient, type: 'topic.comment', title: 'a',
    })
    expect(outcome).toEqual({ inSite: true, email: 'no-address' })
    expect(sent).toHaveLength(0)
    expect(logs).toHaveLength(0)
  })

  it('writes a failed log and keeps the in-site message when the mail server is down (NT-6)', async () => {
    const { store, messages, logs } = storeOf()
    const outcome = await sendNotice(depsOf(store, mailOf(true).mail), throttleOf(), configOf(), {
      from: null, to: recipient, type: 'topic.comment', title: 'a',
    })
    expect(outcome.inSite).toBe(true)
    expect(outcome.email).toBe('failed')
    expect(messages).toHaveLength(1)
    expect(logs[0]).toMatchObject({ status: 'failed', errorMessage: 'smtp down' })
  })

  it('still sends the mail when the message table is down', async () => {
    const { store } = storeOf({ failInsert: true })
    const { mail, sent } = mailOf()
    const outcome = await sendNotice(depsOf(store, mail), throttleOf(), configOf(), {
      from: null, to: recipient, type: 'topic.comment', title: 'a',
    })
    expect(outcome.inSite).toBe(false)
    expect(outcome.email).toBe('sent')
    expect(sent).toHaveLength(1)
  })

  it('never throws, whatever fails', async () => {
    const broken: NotifyStore = {
      ...storeOf().store,
      insertMessage: async () => { throw new Error('a') },
      logEmail: async () => { throw new Error('b') },
    }
    await expect(sendNotice(depsOf(broken, mailOf(true).mail), throttleOf(), configOf(), {
      from: null, to: recipient, type: 'topic.comment', title: 'a',
    })).resolves.toBeTruthy()
  })
})

describe('inbox reads (NT-7)', () => {
  it('clears the unread count on mark-all-read', async () => {
    const { store } = storeOf()
    await sendNotice(depsOf(store, mailOf().mail), throttleOf(), configOf(), {
      from: null, to: recipient, type: 'topic.comment', title: 'a',
    })
    await sendNotice(depsOf(store, mailOf().mail), throttleOf(), configOf(), {
      from: null, to: recipient, type: 'topic.comment', title: 'b',
    })
    expect(await unreadCount(store, recipient)).toBe(2)
    expect(await markAllRead(store, recipient)).toBe(2)
    expect(await unreadCount(store, recipient)).toBe(0)
  })

  it('clamps an absurd page size instead of refusing it', async () => {
    const { store } = storeOf()
    const page = await messagePage(store, recipient, '', 500)
    expect(page.items.length).toBeLessThanOrEqual(MESSAGE_PAGE_MAX)
  })
})

describe('detail links', () => {
  it('routes every topic-shaped type to the topic path', () => {
    for (const type of ['topic.comment', 'comment.reply', 'topic.like', 'topic.favorite', 'topic.recommend', 'topic.delete', 'qa.answer.accepted'] as const) {
      expect(detailPathOf(type, { topicId: 7 })).toBe('/topic/7')
    }
  })

  it('routes an article comment to the article path', () => {
    expect(detailPathOf('article.comment', { articleId: 3 })).toBe('/article/3')
  })

  it('routes a level-up to the task page and a badge to the member centre', () => {
    expect(detailPathOf('level.up')).toBe('/tasks')
    expect(detailPathOf('badge.grant', { memberId: 'm1' })).toBe('/user/m1/badges')
  })

  it('falls back to a section index rather than an empty link', () => {
    expect(detailPathOf('topic.comment')).toBe('/topics')
    expect(detailPathOf('article.comment')).toBe('/articles')
    expect(detailPathOf('badge.grant')).toBe('/user/profile')
  })

  it('joins the base URL without doubling the slash', () => {
    expect(absoluteLink('https://bbs.example.com/', '/topic/1')).toBe('https://bbs.example.com/topic/1')
    expect(absoluteLink('', '/topic/1')).toBe('/topic/1')
  })

  it('composes the subject as site title, dash, notice title', () => {
    expect(subjectOf('我的社区', '有人回复了你')).toBe('我的社区 - 有人回复了你')
    expect(subjectOf('', '有人回复了你')).toBe('有人回复了你')
  })
})
