/**
 * Tag and title rules: the shape checks that happen before anything is written.
 *
 * publish.md §2 fixes the numeric limits (title 128, two to twenty vote options,
 * options 256 each) and the tag rule "按名称取或建". Those limits and the
 * normalisation live here as pure functions so both the create and the edit path
 * use one definition, and a length change is one edit rather than a search.
 *
 * 标签与标题规则：写入任何东西之前发生的形状校验。
 *
 * publish.md §2 固定了数字上限（标题 128、选项 2–20 个、单选项 256），并规定标签「按名称取或建」。
 * 这些上限与归一化作为纯函数住在这里，因此新建与编辑两条路径共用同一个定义，改一次长度就是改一处而不是
 * 全局搜索。
 *
 * @module @veren/forum-publish/tags
 */

import { domainError } from '@veren/forum-domain'

/** Longest accepted title (publish.md §2). 标题最大长度（publish.md §2）。 */
export const TITLE_MAX_CHARS = 128
/** Longest accepted tag. 标签最大长度。 */
export const TAG_MAX_CHARS = 32
/** Most tags one topic may carry. 一个话题最多携带的标签数。 */
export const TAG_MAX_COUNT = 10
/** Shortest accepted vote title. 投票标题最小长度。 */
export const VOTE_TITLE_MAX_CHARS = 128
/** Fewest options a vote may offer. 投票最少选项数。 */
export const VOTE_MIN_OPTIONS = 2
/** Most options a vote may offer. 投票最多选项数。 */
export const VOTE_MAX_OPTIONS = 20
/** Longest accepted option content. 单选项内容最大长度。 */
export const VOTE_OPTION_MAX_CHARS = 256
/** Largest bounty a question may carry, before configuration narrows it further. 问答悬赏的硬上限，配置只能再收窄。 */
export const BOUNTY_HARD_MAX = 100_000

/**
 * Normalize one tag: trim, collapse inner whitespace to a hyphen, lowercase.
 *
 * Case-folding matters because `Rust` and `rust` must resolve to the same tag
 * row; doing it at the boundary means the store never has to guess.
 * 归一化单个标签：去首尾空白、把内部空白折成连字符、转小写。大小写折叠很重要，因为 `Rust` 与 `rust`
 * 必须落到同一行标签；在边界处做掉，存储因此永远不需要猜。
 * @param raw - the tag as the member typed it.
 * @returns the normalized tag, possibly empty.
 */
export function normalizeTag(raw: string): string {
  return raw.trim().replaceAll(/\s+/gu, '-').toLowerCase()
}

/**
 * Normalize a tag list, dropping empties and repeats while preserving order.
 *
 * First-seen order is kept on purpose: an operator reading a topic expects the
 * tags in the order the author wrote them, not alphabetically.
 * 归一化标签列表，丢弃空项与重复项并保留顺序。刻意保留首次出现的顺序：运营者读一条话题时，期望标签按
 * 作者书写的顺序排列，而不是按字母。
 * @param raw - the tags as supplied.
 * @returns the normalized tags.
 * @throws ForumError - generic when a tag is too long or there are too many.
 */
export function normalizeTags(raw: readonly string[]): readonly string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of raw) {
    const tag = normalizeTag(item)
    if (tag === '') continue
    if (tag.length > TAG_MAX_CHARS) throw domainError(`标签不得超过 ${TAG_MAX_CHARS} 字符`, { field: 'tags' })
    if (seen.has(tag)) continue
    seen.add(tag)
    out.push(tag)
  }
  if (out.length > TAG_MAX_COUNT) throw domainError(`标签最多 ${TAG_MAX_COUNT} 个`, { field: 'tags' })
  return out
}

/**
 * Check a title against its limit.
 * @param title - the proposed title.
 * @param required - whether this content kind needs one at all.
 * @throws ForumError - generic, naming the field.
 */
export function validateTitle(title: string | undefined, required: boolean): void {
  if (!required && (title === undefined || title.trim() === '')) return
  if (title === undefined || title.trim() === '') throw domainError('标题不能为空', { field: 'title' })
  if ([...title].length > TITLE_MAX_CHARS) {
    throw domainError(`标题不得超过 ${TITLE_MAX_CHARS} 字符`, { field: 'title' })
  }
}

/** A vote draft as the member submits it. 成员提交的投票草稿。 */
export interface VoteDraft {
  readonly kind: 'single' | 'multiple'
  readonly title: string
  /** Epoch milliseconds; must be in the future. 毫秒时间戳；必须在未来。 */
  readonly expiredAt: number
  /** Options one member may pick in a multiple-choice vote. 多选题中一人可选几项。 */
  readonly voteNum: number
  readonly options: readonly string[]
}

/**
 * Check a vote draft against publish.md §2.
 *
 * `voteNum` is forced to 1 for a single-choice vote rather than rejected,
 * because the design says "单选强制票数为 1" — the client should not have to
 * know which field matters for which mode.
 * 按 publish.md §2 校验投票草稿。单选题的 `voteNum` 被强制为 1 而不是报错，因为设计说的是「单选强制
 * 票数为 1」——客户端不必知道哪种模式该填哪个字段。
 * @param draft - the proposed vote.
 * @param now - current epoch milliseconds.
 * @returns the draft with `voteNum` normalised.
 * @throws ForumError - generic, naming the offending field.
 */
export function validateVoteDraft(draft: VoteDraft, now: number): VoteDraft {
  const title = draft.title.trim()
  if (title === '') throw domainError('投票标题不能为空', { field: 'vote.title' })
  if ([...title].length > VOTE_TITLE_MAX_CHARS) {
    throw domainError(`投票标题不得超过 ${VOTE_TITLE_MAX_CHARS} 字符`, { field: 'vote.title' })
  }
  if (draft.expiredAt <= now) throw domainError('投票截止时间必须晚于当前时间', { field: 'vote.expiredAt' })
  if (draft.options.length < VOTE_MIN_OPTIONS || draft.options.length > VOTE_MAX_OPTIONS) {
    throw domainError(`投票选项应为 ${VOTE_MIN_OPTIONS}–${VOTE_MAX_OPTIONS} 个`, { field: 'vote.options' })
  }
  for (const option of draft.options) {
    const content = option.trim()
    if (content === '') throw domainError('投票选项不能为空', { field: 'vote.options' })
    if ([...content].length > VOTE_OPTION_MAX_CHARS) {
      throw domainError(`投票选项不得超过 ${VOTE_OPTION_MAX_CHARS} 字符`, { field: 'vote.options' })
    }
  }
  if (draft.kind === 'single') return { ...draft, title, voteNum: 1 }
  if (draft.voteNum < 1 || draft.voteNum > draft.options.length) {
    throw domainError('多选可投票数必须在 1 到选项数之间', { field: 'vote.voteNum' })
  }
  return { ...draft, title }
}

/**
 * Check a bounty against configuration and the hard cap.
 * @param bounty - the proposed bounty; `0` or absent means none.
 * @param allowed - whether the site offers bounties at all.
 * @param min - the configured floor.
 * @param max - the configured ceiling.
 * @param required - whether every question must carry one.
 * @throws ForumError - generic, naming the field.
 */
export function validateBounty(
  bounty: number | undefined,
  allowed: boolean,
  min: number,
  max: number,
  required: boolean,
): void {
  const value = bounty ?? 0
  if (value === 0) {
    if (required) throw domainError('本站问答必须设置悬赏', { field: 'bountyScore' })
    return
  }
  if (!allowed) throw domainError('本站未开启问答悬赏', { field: 'bountyScore' })
  if (value < 0) throw domainError('悬赏不能为负', { field: 'bountyScore' })
  if (value > BOUNTY_HARD_MAX) throw domainError(`悬赏不得超过 ${BOUNTY_HARD_MAX}`, { field: 'bountyScore' })
  if (value < min) throw domainError(`悬赏不得低于 ${min}`, { field: 'bountyScore' })
  if (value > max) throw domainError(`悬赏不得超过 ${max}`, { field: 'bountyScore' })
}
