/**
 * Live rest probe: make one character sleep so a later quest has enough energy.
 * 真机休息探针：让一个角色休息，好让后续委托有足够精力。
 *
 * Usage: node scripts/game/rest-probe.mjs --person <id> [--hours 6]
 */
const args = process.argv.slice(2)
const argOf = (name, fallback) => {
  const at = args.indexOf(`--${name}`)
  return at === -1 ? fallback : args[at + 1]
}

const BASE = argOf('base', 'http://127.0.0.1:3080')
const OPERATOR = argOf('operator', 'local-operator-2026')
const PERSON = argOf('person', '')
const HOURS = Number(argOf('hours', '6'))
if (PERSON === '') throw new Error('--person is required')

const response = await fetch(`${BASE}/game/character/api/characters/${encodeURIComponent(PERSON)}/rest`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-game-token': OPERATOR, 'x-game-operator-target': PERSON },
  body: JSON.stringify({ hours: HOURS }),
})
console.log(`POST rest -> ${String(response.status)} ${JSON.stringify(await response.json()).slice(0, 500)}`)
