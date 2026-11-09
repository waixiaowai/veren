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

## Published-version snapshots

`game_plugin_snapshot` records one immutable, content-addressed copy per published
offer version: `(offer_name, version)` is unique, every file's sha256 is stored,
and a startup migration creates the table plus a trigger that refuses any UPDATE.
`ensureSnapshot(offer, version)` resolves the package from the host profile the
character plugin was loaded from (`ctx.baseUrl`), refuses a manifest whose name or
version disagrees (`GAME_SNAPSHOT_UNAVAILABLE`), copies `package.json` plus
`dist/**`/`lib/**` into `snapshotDir` (default
`<dirname(databaseFile)>/plugin-snapshots`), hashes every copied byte and stores the
entry module inside the copy. Each snapshot root also carries one load-infrastructure
`node_modules` entry — a junction to the host profile's `node_modules`, or a mirror of it
plus the captured package's own dependencies when the package is link-installed — so the
runner can `import(entryLocator)` and the module's bare imports resolve; that entry is
outside the hashed file set, so the content identity still covers only published bytes.
The same bytes are idempotent; a changed source or a damaged copy is
`GAME_SNAPSHOT_CONFLICT`. Publishing a version captures the snapshot
first, so a failed capture writes no version row. The runner reads the port through
`ctx.gameCharacter.plugins.{ensureSnapshot,snapshotOf,snapshotsOf}`, and the offer
detail / author workbench expose each version's `contentHash` read-only.

## Studio shared licences

`game_studio_license` records one grant per `(studio_id, offer_name, version)`
(unique index `game_studio_license_combo_uq`); a startup migration creates the table
for databases that predate sharing. A member who owns one exact version may share it
with a studio they belong to, every current member's effective licences then include
that version with `sharedFrom: {studioId, grantId, sourceLicenseId}`, and leaving or
revoking removes it from the next run while the historical row stays. Routes:

| Route | Meaning |
| --- | --- |
| `POST /studios/:id/licenses` | body `{offer, version, requestId}`; the actor must own that personal licence and be a studio member/owner; idempotent per combination, a revoked combination answers `GAME_CONFLICT` |
| `POST /studios/:id/licenses/:grantId/revoke` | body `{requestId}`; the grant owner or the studio owner flips `status` to `revoked`, idempotent, history stays |
| `GET /studios/:id/licenses` | members and the operator read every grant with its status and timestamps |
| `POST /studios/:id/leave` | body `{requestId}`; the member leaves idempotently (the studio owner cannot leave) |
| `POST /studios/:id/members/:personId/remove` | body `{requestId}`; the studio owner removes a member idempotently |

Sharing, revoking and leaving are journaled (`game_write_journal`), so retried
requests replay their first outcome instead of writing a second grant.

## Test-case create route

`POST /testcases` forwards the optional `assertions` field of the body (array or JSON
string) into the case command: a machine-checkable list stores `assertions_json` and
`manual=0`; a case created without assertions stays `needs-review` with `manual=1`.
