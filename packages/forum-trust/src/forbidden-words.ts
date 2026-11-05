/**
 * Forbidden-word matching: two kinds of entry, one matcher.
 *
 * trust.md §2 says entries are either plain words or regular expressions, and
 * both match against title *and* body. The subtle part is that an operator's
 * regular expression is untrusted input: a malformed one must not throw in the
 * middle of a publish request, so compilation is attempted once, cached, and a
 * broken pattern is reported instead of exploding.
 *
 * 违禁词匹配：两种条目，一个匹配器。
 *
 * trust.md §2 规定条目要么是普通词、要么是正则，且两者都对**标题与正文**匹配。微妙之处在于
 * 运营者写的正则是不受信输入：写坏的正则不能在发布请求中途抛错，因此编译只尝试一次并缓存，
 * 坏模式会被报告而不是炸掉。
 *
 * @module @veren/forum-trust/forbidden-words
 */

/** One dictionary entry, as stored. 存储的一条词表条目。 */
export interface ForbiddenWordRecord {
  /** `word` compares substrings case-insensitively; `regex` evaluates the pattern. `word` 不区分大小写地做子串比较；`regex` 求值该模式。 */
  readonly type: 'word' | 'regex'
  readonly word: string
}

/** One entry that matched. 一条命中的条目。 */
export interface ForbiddenHit {
  readonly type: ForbiddenWordRecord['type']
  readonly pattern: string
  /** The text that hit it. 命中的文本。 */
  readonly matched: string
}

/** A compiled dictionary, ready to be reused across requests. 已编译的词表，可跨请求复用。 */
export interface CompiledWordList {
  /** Plain words, lower-cased once at compile time. 普通词，编译时统一转小写。 */
  readonly words: readonly string[]
  /** Compiled patterns, paired with the source text so hits stay explainable. 已编译模式，与源文本成对保留，命中因而可解释。 */
  readonly patterns: readonly { readonly source: string; readonly regex: RegExp }[]
  /** Entries the operator wrote badly; reported, never thrown. 运营者写坏的条目；只报告，绝不抛出。 */
  readonly invalid: readonly string[]
}

/**
 * Compile a dictionary once.
 *
 * Patterns are compiled with the `u` flag and without `g`, so `test` is stateless
 * and two concurrent requests cannot interfere through `lastIndex`.
 * 只编译一次词表。模式带 `u` 且不带 `g`，因此 `test` 无状态，两个并发请求不会通过 `lastIndex` 互相干扰。
 * @param entries - the stored dictionary.
 * @returns the compiled list, including any malformed entries.
 */
export function compileWordList(entries: readonly ForbiddenWordRecord[]): CompiledWordList {
  const words: string[] = []
  const patterns: { source: string; regex: RegExp }[] = []
  const invalid: string[] = []
  for (const entry of entries) {
    if (entry.type === 'word') {
      const word = entry.word.trim().toLowerCase()
      if (word !== '') words.push(word)
      continue
    }
    try {
      patterns.push({ source: entry.word, regex: new RegExp(entry.word, 'u') })
    } catch {
      invalid.push(entry.word)
    }
  }
  return { words, patterns, invalid }
}

/**
 * Match one text against the compiled dictionary.
 *
 * Returns every hit rather than a boolean, because trust.md wants the log to
 * name *which* rule fired — an operator cannot tune a dictionary from
 * "something matched".
 * 把一段文本与已编译词表匹配。返回全部命中而不是布尔值，因为 trust.md 要求日志写明**哪条**规则
 * 命中——运营者无法凭「有东西命中了」去调词表。
 * @param list - the compiled dictionary.
 * @param text - one field's text, title or body.
 * @returns every entry that matched, in dictionary order.
 */
export function matchForbidden(list: CompiledWordList, text: string): readonly ForbiddenHit[] {
  if (text === '') return []
  const lower = text.toLowerCase()
  const hits: ForbiddenHit[] = []
  for (const word of list.words) {
    if (lower.includes(word)) hits.push({ type: 'word', pattern: word, matched: word })
  }
  for (const { source, regex } of list.patterns) {
    const match = regex.exec(text)
    if (match !== null) hits.push({ type: 'regex', pattern: source, matched: match[0] })
  }
  return hits
}

/**
 * Match every field a publish request carries.
 *
 * trust.md §2 is explicit that the check covers the title as well as the body;
 * callers pass whichever fields exist for their content kind, so a tweet (body
 * only) and a topic (title plus body) go through the same function.
 * 匹配一次发布请求携带的每个字段。trust.md §2 明确检查覆盖标题与正文；调用方传入其内容类型实际
 * 存在的字段，因此动态（只有正文）与话题（标题加正文）走同一个函数。
 * @param list - the compiled dictionary.
 * @param fields - the texts to check.
 * @returns every hit across every field.
 */
export function matchFields(list: CompiledWordList, fields: readonly string[]): readonly ForbiddenHit[] {
  return fields.flatMap(text => matchForbidden(list, text))
}
