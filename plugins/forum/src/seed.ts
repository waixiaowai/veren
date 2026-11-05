/**
 * The seed data a freshly installed site starts with.
 *
 * bootstrap.md §2 puts five things in the seed and this module is the list: the
 * owner role with its permission pairs, the default categories, the level ladder,
 * the starter badges and the task board. Everything here is **data**, not logic —
 * the installer writes it once, and the console edits it afterwards.
 *
 * 一个刚安装好的站点初始带有的种子数据。
 *
 * bootstrap.md §2 把五样东西放进种子里，本模块就是那份清单：带权限关联的站长角色、默认节点、等级阶梯、入门徽章与任务
 * 板。这里的一切都是**数据**而不是逻辑——安装器写一次，之后由运营台编辑。
 *
 * @module @veren/forum/seed
 */

import type { MessageType } from '@veren/forum-domain'
import { MESSAGE_TYPES } from '@veren/forum-domain'

/** One category the seed creates. 种子创建的一个节点。 */
export interface SeedCategory {
  readonly id: string
  readonly type: 'normal' | 'qa'
  readonly name: string
  readonly description: string
  readonly sortNo: number
}

/** One level threshold the seed creates. 种子创建的一级门槛。 */
export interface SeedLevel {
  readonly level: number
  readonly needExp: number
  readonly title: string
}

/** One badge the seed creates. 种子创建的一个徽章。 */
export interface SeedBadge {
  readonly id: string
  readonly name: string
  readonly title: string
  readonly description: string
  readonly icon: string
  readonly sortNo: number
}

/** One task the seed creates. 种子创建的一项任务。 */
export interface SeedTask {
  readonly id: string
  readonly groupName: 'newbie' | 'daily' | 'achievement'
  readonly eventType: string
  readonly title: string
  readonly description: string
  readonly period: 'lifetime' | 'daily' | 'weekly' | 'monthly' | 'yearly'
  readonly eventCount: number
  readonly maxFinishCount: number
  readonly score: number
  readonly exp: number
  readonly badgeId: string
}

/** The default categories, two levels deep as the design allows. 默认节点，按设计允许的两级。 */
export const SEED_CATEGORIES: readonly SeedCategory[] = [
  { id: 'c-general', type: 'normal', name: '综合讨论', description: '什么都可以聊的地方。', sortNo: 10 },
  { id: 'c-qa', type: 'qa', name: '问答', description: '提一个问题，等一个答案。', sortNo: 20 },
  { id: 'c-share', type: 'normal', name: '分享', description: '你读到的、看到的、做出来的。', sortNo: 30 },
]

/**
 * The level ladder: five steps, strictly increasing thresholds.
 *
 * Deliberately short. A gradient of five levels is enough to make the next step
 * legible; a ladder of twenty is a spreadsheet nobody tunes.
 * 等级阶梯：五级，门槛严格递增。刻意短：五级的梯度足以让下一步看得见，二十级的阶梯是一张没人会去调的表格。
 */
export const SEED_LEVELS: readonly SeedLevel[] = [
  { level: 1, needExp: 0, title: '新手上路' },
  { level: 2, needExp: 50, title: '常驻居民' },
  { level: 3, needExp: 200, title: '活跃成员' },
  { level: 4, needExp: 600, title: '资深用户' },
  { level: 5, needExp: 1500, title: '社区元老' },
]

/** The starter badges. 入门徽章。 */
export const SEED_BADGES: readonly SeedBadge[] = [
  { id: 'b-first-topic', name: 'first-topic', title: '初见', description: '发布了第一条话题。', icon: '', sortNo: 10 },
  { id: 'b-first-reply', name: 'first-reply', title: '回声', description: '发出了第一条回复。', icon: '', sortNo: 20 },
  { id: 'b-seven-days', name: 'seven-days', title: '七日', description: '连续签到七天。', icon: '', sortNo: 30 },
]

/** The task board: one newbie, one daily and one achievement task. 任务板：各一项新手、每日与成就任务。 */
export const SEED_TASKS: readonly SeedTask[] = [
  {
    id: 't-first-topic', groupName: 'newbie', eventType: 'topic.created', title: '发布第一条话题',
    description: '让这里开始有内容。', period: 'lifetime', eventCount: 1, maxFinishCount: 1,
    score: 5, exp: 10, badgeId: 'b-first-topic',
  },
  {
    id: 't-daily-topic', groupName: 'daily', eventType: 'topic.created', title: '每日发帖',
    description: '每天发布一条话题。', period: 'daily', eventCount: 1, maxFinishCount: 1,
    score: 2, exp: 5, badgeId: '',
  },
  {
    id: 't-first-reply', groupName: 'achievement', eventType: 'comment.created', title: '发出第一条回复',
    description: '参与一次讨论。', period: 'lifetime', eventCount: 1, maxFinishCount: 1,
    score: 3, exp: 8, badgeId: 'b-first-reply',
  },
]

/**
 * The notification switches a fresh site starts with: both channels on for
 * everything except likes and favorites, which would be pure noise by mail.
 *
 * Seeded as data rather than left to the configuration default because the console
 * renders these switches as rows the operator edits; a row that does not exist is a
 * switch with nowhere to be seen.
 * 新站点初始的通知开关：除点赞与收藏外全部双渠道开启（那两类走邮件只是噪音）。作为数据种下而不是留给配置默认值，因为
 * 运营台把这些开关渲染成运营者要编辑的行；不存在的行就是无处可见的开关。
 * @returns the notice configuration value.
 */
export function seedNoticeConfig(): Readonly<Record<MessageType, { readonly site: boolean; readonly email: boolean }>> {
  const notice = {} as Record<MessageType, { site: boolean, email: boolean }>
  for (const type of MESSAGE_TYPES) {
    notice[type] = { site: true, email: type !== 'topic.like' && type !== 'topic.favorite' }
  }
  return notice
}
