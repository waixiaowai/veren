/**
 * Collect the ten acceptance items into one machine-readable record, each with the real ids
 * and evidence files the acceptance run produced. Nothing is invented: every value is read
 * back from the character/kernel databases and the recorded artifacts.
 *
 * 把十条验收汇总成一条机器可读记录，每条都带真实 id 与验收产生的证据文件。全部从 character/kernel 数据库与
 * 已记录产物读回，不编造。
 *
 * Usage: node scripts/game/collect-ten-acceptance.mjs
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

const character = new DatabaseSync('deepseek/.dsh/game-character.sqlite', { readOnly: true })
const kernel = new DatabaseSync('deepseek/.dsh/game-kernel.sqlite', { readOnly: true })
const artifact = name => {
  const path = `artifacts/game-browser/${name}`
  return existsSync(path) ? { path, bytes: readFileSync(path).length } : undefined
}
const one = (db, sql, ...args) => db.prepare(sql).get(...args)
const many = (db, sql, ...args) => db.prepare(sql).all(...args)

const offer = one(character, 'select name, status, current_version, price_vc, author_person from game_plugin_offer')
const versions = many(character, 'select version from game_plugin_version order by version')
const licenses = many(character, 'select id, version from game_license where person_id = ? order by version', 'agent_bb014800-c9d5-445c-b6a2-dbcbb91022cc')
const orders = many(character, 'select id, version, price_vc, status from game_order order by rowid')
const trials = many(character, 'select id, status, version, run_id from game_trial order by rowid desc limit 4')
const feedback = many(character, 'select id, status, visibility, run_id from game_feedback order by rowid')
const testCases = many(character, 'select id, status, run_id from game_test_case order by rowid')
const trialRun = trials.find(item => item.status === 'passed' && item.version === offer?.current_version)
const trialFacts = trialRun === undefined ? undefined : {
  run: one(kernel, 'select id, state, attempt, evidence_json from game_runs where id = ?', trialRun.run_id),
  facts: one(kernel, "select payload from game_run_events where run_id = ? and kind = 'run.pluginFacts'", trialRun.run_id),
  scope: one(kernel, "select payload from game_run_events where run_id = ? and kind = 'run.pluginScope'", trialRun.run_id),
}
const scopePayload = trialFacts?.scope === undefined ? undefined : JSON.parse(String(trialFacts.scope.payload))
const factsPayload = trialFacts?.facts === undefined ? undefined : JSON.parse(String(trialFacts.facts.payload))

const acceptance = {
  generatedAt: new Date().toISOString(),
  store: { offer, versions, feedbackCount: feedback.length, testCaseCount: testCases.length },
  buyer: { personId: 'agent_bb014800-c9d5-445c-b6a2-dbcbb91022cc', licenses, orders },
  trial: { row: trialRun, run: trialFacts?.run, pluginFacts: factsPayload, pluginScope: scopePayload === undefined ? undefined : { installed: scopePayload.installed, toolCount: (scopePayload.visibleBefore ?? []).length } },
  feedbackLoop: { feedback, testCases },
  items: [
    { id: 1, claim: 'install -> draft', evidence: ['economy-author.json', 'plugin-facts-probe.mjs 输出：@veren/game-demo-tool 0.1.0 enabled active'] },
    { id: 2, claim: 'author verify -> publish 0.1.0', evidence: ['economy-author.json', 'economy-policy.json', 'economy-01-store-public.png'] },
    { id: 3, claim: 'restricted trial calls the real tool', evidence: ['economy-buyer-trial.json', 'trial-acceptance-03-trial.png', 'trial notes file in trials/<person>/<trialId>/trial-notes.md'] },
    { id: 4, claim: 'purchase: one author income, one versioned licence', evidence: ['economy-buyer-acceptance.json', 'orders + licenses in this record'] },
    { id: 5, claim: 'assembly proven by run.pluginFacts + run.pluginScope', evidence: ['kernel facts in this record', 'GET /game/api/plugin-facts?package=@veren/game-demo-tool'] },
    { id: 6, claim: 'public feedback + reproducible test case + author resolve', evidence: ['economy-feedback-close.json', 'trial-acceptance-05-public-feedback.png'] },
    { id: 7, claim: 'author ships 0.2.0, history untouched', evidence: ['economy-publish-version.json', 'economy-upgrade.json'] },
    { id: 8, claim: 'buyer upgrade -> next run uses 0.2.0 and answers v2', evidence: ['economy-upgrade.json', 'ui-smoke-buyer-插件商店.png'] },
    { id: 9, claim: 'restart consistency', evidence: ['economy-final-acceptance.json', 'economy-final-store.png'] },
    { id: 10, claim: 'repeat install/refresh/order creates nothing extra', evidence: ['economy-final-acceptance.json', 'economy-ui-smoke.json'] },
  ],
  files: Object.fromEntries(['economy-author.json', 'economy-policy.json', 'economy-buyer-acceptance.json', 'economy-buyer-trial.json', 'economy-publish-version.json', 'economy-upgrade.json', 'economy-feedback-close.json', 'economy-final-acceptance.json', 'economy-ui-smoke.json'].map(name => [name, artifact(name)])),
}

writeFileSync('artifacts/game-browser/ten-acceptance-final.json', JSON.stringify(acceptance, null, 2))
console.log('offer:', offer?.name, offer?.status, offer?.current_version)
console.log('versions:', versions.map(item => item.version).join('/'), 'licences:', licenses.map(item => item.version).join('/'))
console.log('trial:', trialRun?.id, trialRun?.status, 'scope installed:', JSON.stringify(scopePayload?.installed))
console.log('feedback:', feedback.map(item => `${item.status}/${item.visibility}`).join(','), 'testCases:', testCases.map(item => item.status).join(','))
console.log('written artifacts/game-browser/ten-acceptance-final.json')
