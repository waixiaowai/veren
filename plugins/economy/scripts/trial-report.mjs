/**
 * Aggregate the UT-1…UT-5 record sheet into the three acceptance numbers:
 * overall completion rate, average errors per core task and the SEQ mean.
 *
 * The facilitator fills one CSV row per user and task; this module is the single
 * place that turns rows into a verdict, so the numbers in `review.md` can be
 * recomputed instead of retyped. Thresholds come from the design: completion
 * >= 90%, average errors <= 1, SEQ (seven-point) mean >= 5.5, and at least five
 * target users — fewer users yields `partial`, never a made-up pass.
 *
 * 把 UT-1…UT-5 记录表汇总成三个验收数字：总完成率、每核心任务平均错误数、SEQ 均值。
 *
 * 主持者按「每用户每任务一行」填 CSV；本模块是唯一把行变成结论的地方，因此 review.md 里的数字可复算而不是
 * 重抄。阈值来自设计：完成率 ≥90%、平均错误 ≤1、SEQ（七分制）均值 ≥5.5，且至少 5 名目标用户——
 * 人数不足只给 `partial`，绝不编造通过。
 *
 * @module @veren/economy/scripts/trial-report
 */

/** The design thresholds. 设计的验收阈值。 */
export const TRIAL_THRESHOLDS = { completion: 0.9, errors: 1, seq: 5.5, users: 5 }

/** The core tasks a record sheet must cover. 记录表必须覆盖的核心任务。 */
export const TRIAL_TASKS = ['UT-1', 'UT-2', 'UT-3', 'UT-4', 'UT-5']

/**
 * Parse one CSV cell as a number, rejecting empty or non-numeric values.
 * @param label - the column name for the error message.
 * @param value - the raw cell.
 * @returns the number.
 * @throws when the cell is not a finite number.
 */
function numberCell(label, value) {
  const parsed = Number(value)
  if (value === undefined || value.trim() === '' || !Number.isFinite(parsed)) {
    throw new Error(`${label}: "${String(value)}" is not a number`)
  }
  return parsed
}

/**
 * Read the header and return its column names.
 * @param text - the whole sheet.
 * @returns the header cells and the data lines.
 */
function splitSheet(text) {
  const lines = text.split(/\r?\n/u).map(line => line.trim()).filter(line => line !== '')
  const header = lines.shift()
  if (header === undefined) throw new Error('record sheet is empty')
  return { columns: header.split(',').map(cell => cell.trim()), lines }
}

/**
 * Parse one data line into a row.
 * @param columns - the header columns.
 * @param line - the raw line.
 * @param index - the zero-based data index (for messages).
 * @returns the parsed row.
 */
function parseRow(columns, line, index) {
  const cells = line.split(',').map(cell => cell.trim())
  const row = Object.fromEntries(columns.map((column, position) => [column, cells[position]]))
  const task = String(row.task)
  if (!TRIAL_TASKS.includes(task)) throw new Error(`row ${String(index + 2)}: unknown task "${task}"`)
  const completed = numberCell(`row ${String(index + 2)} completed`, row.completed)
  if (completed !== 0 && completed !== 1) throw new Error(`row ${String(index + 2)}: completed must be 0 or 1`)
  const seq = row.seq === undefined || row.seq === '' ? undefined : numberCell(`row ${String(index + 2)} seq`, row.seq)
  if (seq !== undefined && (seq < 1 || seq > 7)) throw new Error(`row ${String(index + 2)}: seq must be within 1–7`)
  return {
    user: String(row.user), task, completed: completed === 1,
    errors: numberCell(`row ${String(index + 2)} errors`, row.errors), seq,
  }
}

/**
 * Parse the record CSV: `user,task,completed,errors,seq`.
 *
 * `completed` is 1/0; `seq` is optional on task rows and filled once per user
 * (the interviewer asks the single SEQ question at the end).
 *
 * @param text - the CSV text, header required.
 * @returns the parsed rows.
 * @throws when the header or a cell is malformed.
 */
export function parseRecordSheet(text) {
  const { columns, lines } = splitSheet(text)
  for (const name of ['user', 'task', 'completed', 'errors']) {
    if (!columns.includes(name)) throw new Error(`record sheet is missing the "${name}" column`)
  }
  return lines.map((line, index) => parseRow(columns, line, index))
}

/**
 * The per-user view of the rows.
 * @param rows - the parsed rows.
 * @returns one entry per user, sorted.
 */
function perUserOf(rows) {
  const users = [...new Set(rows.map(row => row.user))].sort()
  return users.map(user => {
    const userRows = rows.filter(row => row.user === user)
    const done = userRows.filter(row => row.completed).length
    const seqValues = userRows.map(row => row.seq).filter(value => value !== undefined)
    return {
      user, tasks: userRows.length, completed: done,
      completion: done / userRows.length,
      errors: userRows.reduce((sum, row) => sum + row.errors, 0) / userRows.length,
      seq: seqValues.length === 0 ? undefined : seqValues.reduce((sum, value) => sum + value, 0) / seqValues.length,
    }
  })
}

/**
 * Aggregate parsed rows into the acceptance numbers and a verdict.
 * @param rows - the parsed rows.
 * @returns the per-user table, the aggregate numbers and the verdict.
 */
export function aggregateTrial(rows) {
  if (rows.length === 0) throw new Error('record sheet has no rows')
  const perUser = perUserOf(rows)
  const completion = rows.filter(row => row.completed).length / rows.length
  const errors = rows.reduce((sum, row) => sum + row.errors, 0) / rows.length
  const seqValues = rows.map(row => row.seq).filter(value => value !== undefined)
  const seq = seqValues.length === 0 ? undefined : seqValues.reduce((sum, value) => sum + value, 0) / seqValues.length
  const missingTasks = TRIAL_TASKS.filter(task => !rows.some(row => row.task === task))
  const verdict = verdictOf({ completion, errors, seq, users: perUser.length, missingTasks })
  return { perUser, completion, errors, seq, users: perUser.length, missingTasks, verdict }
}

/**
 * Turn the numbers into `pass`, `fail` or `partial`.
 * @param totals - the aggregate numbers plus coverage facts.
 * @returns the verdict word.
 */
export function verdictOf(totals) {
  if (totals.users < TRIAL_THRESHOLDS.users || totals.missingTasks.length > 0) return 'partial'
  if (totals.completion < TRIAL_THRESHOLDS.completion) return 'fail'
  if (totals.errors > TRIAL_THRESHOLDS.errors) return 'fail'
  if (totals.seq === undefined || totals.seq < TRIAL_THRESHOLDS.seq) return 'fail'
  return 'pass'
}

/**
 * Render the aggregate as the markdown block pasted into `review.md`.
 * @param result - the aggregate.
 * @returns the markdown text.
 */
export function renderReport(result) {
  const lines = [
    '| 用户 | 完成任务 | 完成率 | 平均错误 | SEQ |',
    '| --- | --- | --- | --- | --- |',
    ...result.perUser.map(user => `| ${user.user} | ${String(user.completed)}/${String(user.tasks)} | ${(user.completion * 100).toFixed(0)}% | ${user.errors.toFixed(2)} | ${user.seq === undefined ? '—' : user.seq.toFixed(2)} |`),
    `| **合计** | **${String(result.perUser.reduce((sum, user) => sum + user.completed, 0))}/${String(result.perUser.reduce((sum, user) => sum + user.tasks, 0))}** | **${(result.completion * 100).toFixed(1)}%** | **${result.errors.toFixed(2)}** | **${result.seq === undefined ? '—' : result.seq.toFixed(2)}** |`,
    '',
    `人数 ${String(result.users)} / 阈值 ${String(TRIAL_THRESHOLDS.users)}；完成率阈值 ${(TRIAL_THRESHOLDS.completion * 100).toFixed(0)}%、平均错误阈值 ${String(TRIAL_THRESHOLDS.errors)}、SEQ 阈值 ${String(TRIAL_THRESHOLDS.seq)}。`,
    `判定：**${result.verdict}**${result.missingTasks.length === 0 ? '' : `（缺任务：${result.missingTasks.join('、')}）`}`,
  ]
  return lines.join('\n')
}
