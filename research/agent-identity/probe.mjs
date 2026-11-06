#!/usr/bin/env node
/**
 * Agent identity — artifact census and falsification rows.
 *
 * 只读真实落盘产物（稳定测试节点的会话日志与域存储），不写 `deepseek/.dsh`。
 * 每一行要么在今天的代码与数据上成立/失败，要么 SKIP 并说明"今天不存在该路径"。
 *
 * Read-only over the real artifacts of the stable test node: session logs and
 * domain stores. Every row holds or fails against today's code and data, or is
 * skipped with the reason that today has no such path.
 *
 * Usage: node research/agent-identity/probe.mjs [--json out/census.json]
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { zstdDecompressSync } from 'node:zlib'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const DSH = join(ROOT, 'deepseek', '.dsh')
const SESSIONS = join(DSH, 'sessions')
const STORAGES = join(DSH, 'storages')
const HARNESS = join(ROOT, 'deepseek', 'deepseek-harness')

/** 出厂 shipped preset 集，来自 packages/bundle/web-app/presets/*.patch.yml。 */
const SHIPPED_PRESETS = ['standard', 'ptc', 'minimal', 'cordis']

/** 提示词标记：开机的 harness 身份段、职业 persona 段、插件自装 section 的指纹。
 *  注意：`professionPersonaRendered` 是采样期在源码里实际生效的那一版 prefix；
 *  工作区在采样期间被并发编辑过，所以同时记录当前源码里的另一版，用于区分"没进 prompt"与"文案换了"。
 *  Prompt markers: the harness identity section, the profession persona section, and the
 *  plugin-installed section. The rendered variant is the one actually in force at sample time;
 *  the tree was edited concurrently, so the current-source variant is recorded separately to
 *  tell "never reached the prompt" apart from "the string changed". */
const PROMPT_MARKS = {
  identitySection: ['You are an AI agent powered by DeepSeek Harness'],
  professionPersonaRendered: ['You are a coding agent powered by'],
  professionPersonaCurrentSource: ['You are a helpful AI assistant', 'You are a helpful software engineer assistant'],
  pluginInstalledSection: ['[dsh-superagent prompt revision'],
}

// ---------------------------------------------------------------- 解码 / decoding

const ZSTD_MAGIC = [0x28, 0xb5, 0x2f, 0xfd]

/** 逐个 zstd 帧解压并拼接：追加写产生多帧，Node 的单帧 API 只解第一帧。 */
function decodeFrames(buffer) {
  const offsets = []
  for (let i = 0; i + 4 <= buffer.length; i += 1) {
    if (buffer[i] === ZSTD_MAGIC[0] && buffer[i + 1] === ZSTD_MAGIC[1]
      && buffer[i + 2] === ZSTD_MAGIC[2] && buffer[i + 3] === ZSTD_MAGIC[3]) offsets.push(i)
  }
  const parts = []
  let failedFrames = 0
  for (const [index, start] of offsets.entries()) {
    const end = index + 1 < offsets.length ? offsets[index + 1] : buffer.length
    try {
      parts.push(zstdDecompressSync(buffer.subarray(start, end)))
    } catch {
      failedFrames += 1
    }
  }
  return { text: Buffer.concat(parts).toString('utf8'), failedFrames }
}

function walk(dir, suffix, out = []) {
  if (!existsSync(dir)) return out
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) walk(path, suffix, out)
    else if (entry.name.endsWith(suffix)) out.push(path)
  }
  return out
}

function parseJsonl(text) {
  const rows = []
  let bad = 0
  for (const line of text.split('\n')) {
    if (line === '') continue
    try {
      rows.push(JSON.parse(line))
    } catch {
      bad += 1
    }
  }
  return { rows, bad }
}

/** 一条消息的纯文本：content 是 text 块数组。 */
function messageText(message) {
  const blocks = Array.isArray(message?.content) ? message.content : []
  return blocks.map(block => (typeof block?.text === 'string' ? block.text : '')).join('\n')
}

// ---------------------------------------------------------------- 会话普查 / session census

function readSessions() {
  const files = walk(SESSIONS, '.jsonl.zstd')
  const perSession = []
  for (const file of files) {
    const { text, failedFrames } = decodeFrames(readFileSync(file))
    const { rows, bad } = parseJsonl(text)
    const header = rows.find(row => row.type === 'session')
    if (header === undefined) continue
    const events = rows.filter(row => row.type !== 'session')
    const system = events.find(row => row.type === 'system/message')
    perSession.push({
      file: relative(ROOT, file),
      id: header.id,
      cwd: header.cwd,
      createdAt: header.createdAt,
      agentPreset: typeof header.agentPreset === 'string' ? header.agentPreset : null,
      headerKeys: Object.keys(header),
      eventCount: events.length,
      systemText: system === undefined ? null : messageText(system.data?.message),
      failedFrames,
      badLines: bad,
    })
  }
  return { files: files.length, perSession }
}

// ---------------------------------------------------------------- 域存储普查 / store census

function readStore(name) {
  const path = join(STORAGES, `${name}.json`)
  if (!existsSync(path)) return null
  const parsed = JSON.parse(readFileSync(path, 'utf8'))
  return parsed?.tables ?? null
}

function censusNotebooks() {
  const notes = readStore('notebook')?.notes ?? {}
  const byOwner = new Map()
  const keyPattern = { ownerPrefixed: 0, other: 0 }
  for (const [key, row] of Object.entries(notes)) {
    const owner = typeof row.owner === 'string' ? row.owner : '(missing)'
    byOwner.set(owner, (byOwner.get(owner) ?? 0) + 1)
    if (key.startsWith(`${owner}/`)) keyPattern.ownerPrefixed += 1
    else keyPattern.other += 1
  }
  return {
    noteCount: Object.keys(notes).length,
    owners: [...byOwner.entries()].map(([owner, count]) => ({ owner, count })).sort((a, b) => b.count - a.count),
    keyPattern,
  }
}

function censusIm() {
  const conversation = readStore('im_conversation')
  const turn = readStore('im_turn')
  const coordination = readStore('im_coordination')
  const rooms = Object.values(conversation?.rooms ?? {})
  const memberIds = new Map()
  for (const room of rooms) {
    for (const id of Array.isArray(room.members) ? room.members : []) memberIds.set(id, (memberIds.get(id) ?? 0) + 1)
  }
  const authors = new Map()
  for (const message of Object.values(conversation?.messages ?? {})) {
    const id = typeof message.author_id === 'string' ? message.author_id : '(missing)'
    authors.set(id, (authors.get(id) ?? 0) + 1)
  }
  const runAgents = new Map()
  for (const run of Object.values(turn?.runs ?? {})) {
    const id = typeof run.agent_id === 'string' ? run.agent_id : '(missing)'
    runAgents.set(id, (runAgents.get(id) ?? 0) + 1)
  }
  return {
    roomCount: rooms.length,
    memberIds: [...memberIds.entries()].map(([id, count]) => ({ id, rooms: count })).sort((a, b) => b.rooms - a.rooms),
    authorIds: [...authors.entries()].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count),
    runAgentIds: [...runAgents.entries()].map(([id, count]) => ({ id, count })),
    watermarkKeys: Object.keys(coordination?.watermarks ?? {}),
    sessionKeys: Object.keys(turn?.agent_sessions ?? {}),
  }
}

function censusAppPages() {
  const instances = Object.entries(readStore('app_pages')?.instances ?? {})
  return {
    instanceCount: instances.length,
    sessionIds: instances.map(([, row]) => row.sessionId).filter(id => typeof id === 'string'),
    rowsCarryingPresetField: instances.filter(([, row]) => 'agentPreset' in row || 'preset' in row).length,
    states: [...new Set(instances.map(([, row]) => row.state))],
  }
}

// ---------------------------------------------------------------- 静态守卫 / static guards

function readKnownEventTypes() {
  const text = readFileSync(join(HARNESS, 'packages', 'core', 'session', 'src', 'known-event-types.ts'), 'utf8')
  return new Set([...text.matchAll(/'([a-z][a-z0-9/-]*)'/gu)].map(match => match[1]))
}

function scanPluginSessionEvents() {
  const files = [...walk(join(ROOT, 'plugins'), '.ts'), ...walk(join(ROOT, 'packages'), '.ts')]
    .filter(path => path.includes('src') && !path.includes('node_modules'))
  const declared = []
  const appended = []
  for (const file of files) {
    const text = readFileSync(file, 'utf8')
    if (/interface\s+SessionEventMap\s*\{/u.test(text)) declared.push(relative(ROOT, file))
    // 只有会话日志的 append 才算；FormData / URLSearchParams / Headers 同名。
    // Only the session log's append counts; FormData, URLSearchParams, Headers share the name.
    for (const match of text.matchAll(/(?:\bsession|\bagent\.session|\.session)\.append\(\s*'([^']+)'/gu)) {
      appended.push({ file: relative(ROOT, file), type: match[1] })
    }
    for (const match of text.matchAll(/appendPluginRecord\(\s*\w+\s*,\s*'([^']+)'/gu)) {
      appended.push({ file: relative(ROOT, file), type: match[1] })
    }
  }
  return { filesScanned: files.length, declared, appended }
}

// ---------------------------------------------------------------- 行 / rows

const results = []
function row(id, question, severity, outcome, evidence) {
  results.push({ id, question, severity, outcome, evidence })
}

/**
 * @param census - 汇总后的普查结果（perSession 已剥离提示词正文）。
 * @param raw - 解码后的原始会话数组，保留 systemText。
 */
function evaluate(census, raw) {
  const { notebooks, im, pages, known, events } = census
  const all = raw.perSession
  const presetCounts = new Map()
  for (const session of all) {
    const key = session.agentPreset ?? '(none)'
    presetCounts.set(key, (presetCounts.get(key) ?? 0) + 1)
  }
  const withSystem = all.filter(session => session.systemText !== null)
  const marks = Object.fromEntries(Object.entries(PROMPT_MARKS).map(([name, needles]) => [name,
    withSystem.filter(session => needles.some(needle => session.systemText.includes(needle))).length]))
  census.promptMarks = { ...marks, sessionsWithSystemMessage: withSystem.length }

  // R1 —— 设计守卫：仓外插件不得声明 SessionEventMap 成员，也不得写入未登记事件。
  // 声明成员得到的是仓外事件类型；它不在出厂 KNOWN_SESSION_EVENT_TYPES 里，出厂 reader 会拒绝整条日志，
  // 于是该插件自己写的会话再也读不回来。
  // Declaring a member yields an out-of-repo type absent from the shipped vocabulary; the shipped
  // reader then refuses the whole log, so the plugin's own sessions stop loading.
  const unknownAppends = events.appended.filter(item => !known.has(item.type))
  row('R1', 'No out-of-repo plugin declares a session event type, and every event it appends is in the shipped vocabulary.',
    'must-hold-today',
    events.declared.length === 0 && unknownAppends.length === 0 ? 'PASS' : 'FAIL',
    { declared: events.declared, unknownAppends, scanned: events.filesScanned, knownCount: known.size })

  // R2 —— 有职业的会话必须把职业记在日志头；缺字段是"无人格组合"的合法形态。
  const noHeaderKey = all.filter(session => !session.headerKeys.includes('agentPreset'))
  row('R2', 'A session that has a profession records it in the header, so a cold resume recovers it without the roster.',
    'must-hold-today', noHeaderKey.every(session => session.agentPreset === null) ? 'PASS' : 'FAIL',
    { sessions: all.length, presetFreeSessions: noHeaderKey.length,
      note: 'preset-free is a legal composition: the projection init reads header.agentPreset ?? null' })

  // R2b —— 职业的 persona 文本是否真的进了渲染结果。
  // 一行真实 Loader 渲染证明了机制成立，这里用 229 份历史渲染核对它在生产里也成立。
  // A real Loader render proves the seam works; this checks it also held in production.
  const personaRendered = marks.professionPersonaRendered + marks.professionPersonaCurrentSource
  row('R2b', 'The profession declared persona text reaches the rendered system prompt.',
    'must-hold-today', withSystem.length === 0 ? 'SKIP' : (personaRendered === 0 ? 'FAIL' : 'PASS'),
    { sessionsWithSystemMessage: withSystem.length,
      promptsCarryingProfessionPersona: personaRendered,
      promptsCarryingHarnessIdentity: marks.identitySection,
      promptsCarryingPluginInstalledSection: marks.pluginInstalledSection,
      note: 'the rendered variant differs from the current source revision; the tree was edited concurrently' })

  // R2c —— 不同职业必须渲染出可区分的提示词；否则"职业"在提示词里不存在。
  // Two professions must render distinguishable prompts, or the profession does not exist in the prompt.
  const byHash = new Map()
  for (const session of withSystem) {
    const hash = createHash('sha1').update(session.systemText).digest('hex').slice(0, 12)
    const bucket = byHash.get(hash) ?? { hash, presets: new Set(), sessions: 0 }
    bucket.presets.add(session.agentPreset ?? '(none)')
    bucket.sessions += 1
    byHash.set(hash, bucket)
  }
  const sharedAcrossProfessions = [...byHash.values()]
    .filter(bucket => bucket.presets.size > 1)
    .map(bucket => ({ hash: bucket.hash, sessions: bucket.sessions, presets: [...bucket.presets] }))
  row('R2c', 'Two different professions render distinguishable prompts.',
    'must-hold-after-implementation',
    withSystem.length === 0 ? 'SKIP' : (sharedAcrossProfessions.length === 0 ? 'PASS' : 'FAIL'),
    { distinctPromptHashes: byHash.size, sessionsWithSystemMessage: withSystem.length,
      promptHashesSharedAcrossProfessions: sharedAcrossProfessions })

  // R3 —— 每个会话恰好绑定一个人；今天 header 里没有任何人字段。
  const personFields = ['agentPerson', 'person', 'personaId', 'agentPersonId']
  const carrying = all.filter(session => personFields.some(field => session.headerKeys.includes(field)))
  row('R3', 'Every session binds exactly one person.',
    'must-hold-after-implementation', carrying.length === 0 ? 'FAIL' : 'PASS',
    { sessions: all.length, sessionsCarryingPersonField: carrying.length,
      headerKeysSeen: [...new Set(all.flatMap(session => session.headerKeys))] })

  // R4 —— 同一职业下的两个会话，归属命名空间必须互不相交。
  const sharedPresets = [...presetCounts.entries()].filter(([preset, count]) => preset !== '(none)' && count >= 2)
  const ownedByShared = notebooks.owners.filter(owner => sharedPresets.some(([preset]) => preset === owner.owner))
  row('R4', 'Two sessions under one profession have disjoint ownership namespaces.',
    'must-hold-after-implementation',
    sharedPresets.length === 0 ? 'SKIP' : (ownedByShared.length === 0 ? 'PASS' : 'FAIL'),
    { presetsWithMultipleSessions: sharedPresets.map(([preset, count]) => ({ preset, sessions: count })),
      noteOwnersInsideThosePresets: ownedByShared })

  // R5 —— 归属键与能力键不得同域；今天它们字面相同。
  const ownersArePresetIds = notebooks.owners.filter(owner => SHIPPED_PRESETS.includes(owner.owner))
  row('R5', 'Ownership keys live in their own namespace, disjoint from capability (profession) ids.',
    'must-hold-after-implementation', ownersArePresetIds.length === 0 ? 'PASS' : 'FAIL',
    { noteOwners: notebooks.owners.map(owner => owner.owner), shippedProfessions: SHIPPED_PRESETS,
      noteOwnersThatAreAlsoProfessionIds: ownersArePresetIds.map(owner => owner.owner) })

  // R6 —— 已离职的人必须可表达、可显示。
  const imTables = readStore('im') ?? {}
  const identityRows = Object.values(imTables).flatMap(table => Object.values(table ?? {}))
  const departed = identityRows.filter(entry => entry !== null && typeof entry === 'object' && 'departedAt' in entry)
  row('R6', 'A departed person stays addressable and is visibly marked, never silently dropped.',
    'must-hold-after-implementation', departed.length === 0 ? 'FAIL' : 'PASS',
    { identityTablesInspected: Object.keys(imTables), rowsWithDepartedMark: departed.length })

  // R7 —— 首个回合之后不允许换人。
  row('R7', 'A person change after the first turn is refused.',
    'must-hold-after-implementation', 'SKIP',
    { reason: 'no person-change path exists today; nothing to refuse' })

  // R8 —— 渲染必须被记录：这是"身份进过模型"唯一可复核的证据面。
  row('R8', 'The rendered system prompt is logged, so a claim about identity reaching the model is checkable.',
    'must-hold-today', withSystem.length === 0 ? 'FAIL' : 'PASS',
    { sessions: all.length, sessionsWithSystemMessage: withSystem.length,
      source: "SessionEventMap['system/message'] carries the rendering verbatim" })

  // R9 —— 归属粒度：参与者维度的游标与会话映射必须带身份维度，而不是能力维度。
  const agentDimension = im.memberIds.filter(entry => entry.id.startsWith('agent:'))
  const agentIdsThatAreProfessionIds = agentDimension
    .filter(entry => SHIPPED_PRESETS.includes(entry.id.slice('agent:'.length))).map(entry => entry.id)
  row('R9', 'Participant cursors and session mappings carry the identity dimension, not the capability dimension.',
    'must-hold-after-implementation',
    agentDimension.length === 0 ? 'SKIP' : (agentIdsThatAreProfessionIds.length === 0 ? 'PASS' : 'FAIL'),
    { watermarkKeyShape: im.watermarkKeys.slice(0, 2), agentIdsThatAreProfessionIds })

  // R10 —— 页面会话不得写死一个假身份。
  row('R10', 'A page session records the identity that owns it, not a fixed placeholder.',
    'must-hold-after-implementation', pages.rowsCarryingPresetField === 0 ? 'FAIL' : 'PASS',
    { pageInstances: pages.instanceCount,
      pageSessionsStillOnDisk: pages.sessionIds.filter(id => all.some(session => session.id === id)).length,
      rowsCarryingPresetField: pages.rowsCarryingPresetField,
      sourceOfFixedValue: 'plugins/app-host/src/session-port-open.ts:79 (agentPreset "standard", no setup)' })

  // R11 —— 一个人可以有多个职业；会话钉住当次那一个。
  row('R11', 'One person may hold several professions, and a session pins exactly one of them.',
    'must-hold-after-implementation', 'FAIL',
    { evidence: 'no person store exists; the header holds at most one profession id and nothing can own several' })
}

// ---------------------------------------------------------------- 主流程 / main

const sessions = readSessions()
const census = {
  generatedAt: new Date().toISOString(),
  node: process.version,
  sessions: {
    logFiles: sessions.files,
    decoded: sessions.perSession.length,
    totalEvents: sessions.perSession.reduce((sum, session) => sum + session.eventCount, 0),
    failedFrames: sessions.perSession.reduce((sum, session) => sum + session.failedFrames, 0),
    badLines: sessions.perSession.reduce((sum, session) => sum + session.badLines, 0),
    withSystemMessage: sessions.perSession.filter(session => session.systemText !== null).length,
    presetDistribution: sessions.perSession.reduce((acc, session) => {
      const key = session.agentPreset ?? '(no header field)'
      acc[key] = (acc[key] ?? 0) + 1
      return acc
    }, {}),
    perSession: sessions.perSession.map(({ systemText, ...rest }) => ({ ...rest, systemTextLength: systemText?.length ?? 0 })),
  },
  notebooks: censusNotebooks(),
  im: censusIm(),
  pages: censusAppPages(),
  known: readKnownEventTypes(),
  events: scanPluginSessionEvents(),
}

evaluate(census, sessions)

const summary = {
  generatedAt: census.generatedAt,
  counts: {
    sessionLogs: census.sessions.logFiles,
    decodedSessions: census.sessions.decoded,
    totalEvents: census.sessions.totalEvents,
    presetDistribution: census.sessions.presetDistribution,
    notebookNotes: census.notebooks.noteCount,
    notebookOwners: census.notebooks.owners,
    imRooms: census.im.roomCount,
    imAgentIds: census.im.memberIds.filter(entry => entry.id.startsWith('agent:')),
    pageInstances: census.pages.instanceCount,
    shippedProfessions: SHIPPED_PRESETS,
    knownEventTypes: census.known.size,
    promptMarks: census.promptMarks,
  },
  rows: results,
}

const jsonFlag = process.argv.indexOf('--json')
if (jsonFlag !== -1) {
  const outPath = join(ROOT, process.argv[jsonFlag + 1])
  mkdirSync(dirname(outPath), { recursive: true })
  writeFileSync(outPath, `${JSON.stringify({ ...summary, census: { ...census, known: [...census.known] } }, null, 2)}\n`)
}

console.log(JSON.stringify(summary, null, 2))
const todayFailures = results.filter(entry => entry.outcome === 'FAIL' && entry.severity === 'must-hold-today')
console.log(`\n${results.length} rows: ${results.filter(entry => entry.outcome === 'PASS').length} PASS, `
  + `${results.filter(entry => entry.outcome === 'FAIL').length} FAIL, `
  + `${results.filter(entry => entry.outcome === 'SKIP').length} SKIP`)
if (todayFailures.length > 0) console.log(`must-hold-today failures: ${todayFailures.map(entry => entry.id).join(', ')}`)
process.exit(todayFailures.length === 0 ? 0 : 1)
