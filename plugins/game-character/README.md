# @veren/game-character

Durable characters for the playable game: one row per `agent-person` plus
per-profession proficiency, learned skills and owned equipment. It applies
[`@veren/game-domain`](../game-domain) rules on every write, so a rest, a finished
job, an equip or a maintenance changes real rows in one transaction.

## What it owns

| Table | Meaning |
| --- | --- |
| `game_characters` | person id, name, profession, energy, focus, credit, mood |
| `game_proficiency` | proficiency per person and profession |
| `game_skills` | learned skill id and level |
| `game_equipment` | owned item, slot, install ref, durability |

`CharacterBook` is the only writer: `create`, `read`, `rest`, `applyWork`,
`equipItem`, `maintainItem`. `GameCharacterService` exposes it as
`ctx.gameCharacter`, using the shared data source when it already carries these
tables and otherwise opening `game-character.sqlite` (resolved against
`DSH_HOME`).

## Boundary

No scheduling, no model calls, no VC. Character stats are game state; the
economy slice will read and pay them separately.
