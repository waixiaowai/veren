/**
 * Collect the follow-up acceptance evidence into one record: old-version snapshots, feedback
 * ownership, case-bound repair proof, executable assertions, concurrent trials, studio sharing
 * and UI key audit. Every value is read from the real databases or the recorded artifacts.
 *
 * 汇总收尾验收证据：旧版本快照、反馈归属、案例修复证明、可执行断言、并发试用、工作室共享、UI key 审计。
 * 全部从真实数据库或已记录产物读回。
 *
 * Usage: node scripts/game/collect-followup-acceptance.mjs
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

const artifact = name => (existsSync(`artifacts/game-browser/${name}`) ? JSON.parse(readFileSync(`artifacts/game-browser/${name}`, 'utf8')) : undefined)
const character = new DatabaseSync('deepseek/.dsh/game-character.sqlite', { readOnly: true })
const kernel = new DatabaseSync('deepseek/.dsh/game-kernel.sqlite', { readOnly: true })
const one = (db, sql, ...args) => db.prepare(sql).get(...args)
const many = (db, sql, ...args) => db.prepare(sql).all(...args)

const latestTrial = version => one(character, 'select id, status, run_id, version, tokens from game_trial where version = ? order by rowid desc limit 1', version)
const snapshotOfRun = runId => {
  const fact = one(kernel, "select payload from game_run_events where run_id = ? and kind = 'run.pluginSnapshot'", runId)
  return fact === undefined ? undefined : JSON.parse(String(fact.payload))
}
const trialEvidence = version => {
  const trial = latestTrial(version)
  return trial === undefined ? undefined : { trial, snapshot: snapshotOfRun(trial.run_id) }
}

const concurrent = artifact('concurrent-trials.json')
const snapshots = many(character, 'select offer_name, version, substr(content_hash, 1, 12) as hash, captured_by from game_plugin_snapshot order by version')
const feedback = many(character, "select id, version, status, visibility, fixed_version from game_feedback where fixed_version != '' order by rowid desc limit 3")
const cases = many(character, 'select id, version, status, manual, feedback_id from game_test_case order by rowid desc limit 5')
const studioGrants = many(character, 'select studio_id, offer_name, version, status from game_studio_license order by rowid desc limit 5')
const record = {
  generatedAt: new Date().toISOString(),
  singleVersionTrial: { old: trialEvidence('0.3.0'), current: trialEvidence('0.4.0') },
  snapshots,
  feedbackOwnership: artifact('feedback-ownership.json') === undefined ? undefined : {
    feedbackId: artifact('feedback-ownership.json').feedbackId,
    refusals: artifact('feedback-ownership.json').refusals,
    privateReads: artifact('feedback-ownership.json').privateReads,
    publicRowKeys: Object.keys(artifact('feedback-ownership.json').publicRow ?? {}),
  },
  boundRepair: artifact('feedback-case-resolve.json'),
  negativeAssertions: artifact('testcase-assertion-negative.json'),
  concurrentTrials: concurrent === undefined ? undefined : { rows: concurrent.rows, snapshots: concurrent.snapshots },
  studioSharing: artifact('studio-sharing.json'),
  uiKeyAudit: artifact('ui-key-audit.json'),
  database: { feedback, cases, studioGrants },
}
writeFileSync('artifacts/game-browser/followup-acceptance.json', JSON.stringify(record, null, 2))
console.log('old 0.3.0 ::', JSON.stringify(record.singleVersionTrial.old?.snapshot?.version), record.singleVersionTrial.old?.trial?.status)
console.log('current 0.4.0 ::', JSON.stringify(record.singleVersionTrial.current?.snapshot?.version), record.singleVersionTrial.current?.trial?.status)
console.log('snapshots ::', JSON.stringify(snapshots.map(item => `${item.version}:${item.hash}`)))
console.log('concurrent ::', JSON.stringify((concurrent?.rows ?? []).map(row => `${row.version}:${row.status}`)))
console.log('uiKeyAudit dupWarnings ::', record.uiKeyAudit?.duplicateKeyWarnings)
console.log('written artifacts/game-browser/followup-acceptance.json')
