/**
 * Live quest-run probe: creates a character through the operator management plane,
 * then takes and dispatches a quest as one durable command, so the host really
 * creates the work agent session the game is supposed to pay.
 *
 * 真机委托探针：先经操作者管理面创建角色，再把"接取并派发"作为一条持久命令发出，让宿主真正创建游戏要结算的
 * 工作 agent 会话。
 *
 * Usage: node scripts/game/quest-run-probe.mjs --person <id> --quest <id> [--base ...] [--operator ...]
 */
const args = process.argv.slice(2)
const argOf = (name, fallback) => {
  const at = args.indexOf(`--${name}`)
  return at === -1 ? fallback : args[at + 1]
}

const BASE = argOf('base', 'http://127.0.0.1:3080')
const OPERATOR = argOf('operator', 'local-operator-2026')
const PERSON = argOf('person', '')
const QUEST = argOf('quest', 'quest-first-summary')

/** Call one route with the operator management plane. */
async function operatorCall(path, body) {
  const response = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-game-token': OPERATOR, 'x-game-operator-target': PERSON },
    body: JSON.stringify(body),
  })
  const parsed = await response.json()
  console.log(`POST ${path} -> ${String(response.status)} ${JSON.stringify(parsed).slice(0, 700)}`)
  return parsed
}

if (PERSON === '') throw new Error('--person is required')
await operatorCall('/game/character/api/characters', { profession: 'researcher', requestId: `probe-character-${String(Date.now())}` })
await operatorCall(`/game/api/quests/${QUEST}/run`, { createdBy: PERSON })
