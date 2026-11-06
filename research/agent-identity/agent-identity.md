# Agent identity: adjudication and falsification

**Question.** Preset should mean *a kind of person / a profession*. A *person* should have a name, nickname, age, avatar and story. What must change — and what must be decided before anything changes?

**Answer in one line.** Nothing about the preset definition needs to change. What is missing is the layer that all existing data keys already silently assume: a durable **person**. `agentPreset` today is a capability label that has been conscripted into serving as identity, attribution and ownership; in 331 real sessions and 229 real rendered prompts it never once speaks as a self.

Evidence is byte-level over `deepseek/.dsh` (the stable test node). Reproduce everything with:

```
node research/agent-identity/probe.mjs --json research/agent-identity/out/census.json
```

---

## 0. How these artifacts have to be read

Two traps, both hit independently during this round.

**Trap 1 — the display layer rewrites prompt sentences.** This machine's read path renders `You are an AI agent powered by DeepSeek Harness.` and `You are a worker.` as `You are a helpful AI assistant.` when the text is shown back through a tool result. An early pass of mine counted that rendered string and reported the preset persona as present; the same false positive appeared in an independent pass. All counts below come from raw decompressed bytes in Node, never from displayed text. This is the single easiest way to fake a PASS on this question.

**Trap 2 — session logs are multi-frame zstd.** `session.v4.jsonl.zstd` holds one frame per append. Node's `zstdDecompressSync` decodes only the first frame, so a 48 KB log reads as its 216-byte header. The probe splits on the zstd magic and decodes each frame; 0 frame failures, 0 line failures across 331 logs.

---

## 1. Census

### 1.1 Scale

| Metric | Value |
|---|---|
| Session log files | 331 (331 unique header ids, no duplicates, 7 workspace slugs) |
| Decoded | 331 / 331 |
| Events | 21,657 |
| Frame / line failures | 0 / 0 |
| Sessions with a rendered system prompt | 229 (259 `system/message` events) |
| Shipped professions on this node | `standard`, `ptc`, `minimal`, `cordis` |
| Session event vocabulary understood by this build | 63 types |

### 1.2 What profession each session records

| `header.agentPreset` | Sessions |
|---|---|
| `standard` | 296 |
| absent (`null`) | 32 |
| `ptc` | 1 |
| `dsh-superagent-router` | 1 |
| `dsh-superagent-worker` | 1 |

Header keys are fixed at eight: `type, version, id, createdAt, cwd, isSeeded, delegationDepth, agentPreset`. **No person-shaped key exists in any header**, and a scan of every event key produced 37 person-like paths that are all structural (`message.role`, `tool.name`, `job.owner` = a session id, tool JSON-schema parameters). Zero hits for a name, nickname, persona or avatar field.

### 1.3 The rendered prompt, quoted

All four shipped presets declare a `dsh-persona` row. If a preset were mounted, its `prefix` would be in the rendering. In 229 real prompts it is not:

| Prompt marker (raw bytes) | Sessions |
|---|---|
| Deployment persona — `You are an AI agent powered by DeepSeek Harness.` | 228 |
| Shipped preset persona — `You are a helpful AI assistant.` / `… software engineer assistant.` | **0** |
| Plugin-installed prompt section — `[dsh-superagent prompt revision` | 2 |

Verbatim heads, exactly as stored:

- `standard`, `session-c0a3854a-…` (6,486 chars):
  `You are an AI agent powered by DeepSeek Harness.\n\nYou are a coding agent powered by the global:deepseek-v4.1-flash-sg model.\n\nTokens prefixed with the at-sign are paths…`
- `ptc`, `session-fe1fa430-…` (2,752 chars): same two opening lines; **no "PTC mode", no profession name, no character paragraph**.
- `dsh-superagent-router`, `orchestrator-007cd17e…` (44,319 chars):
  `[dsh-superagent prompt revision 0]\nThe orchestrator decides candidates…\nYou are the orchestrator: assess and route requests…`

The decisive detail: one 2,752-character prompt with sha1 prefix `ccad17c1` is shared byte-for-byte by sessions recording **`ptc` (1), `null` (12) and `standard` (6)**. Three different recorded professions, one identical self. Across all 259 messages, `preset`, `persona` and `Standard mode` occur zero times.

The only per-agent identity that has ever spoken in this data came from a plugin calling `systemPrompt.section()` directly on an agent context (`plugins/dsh-superagent/src/app/sessions.ts`), not from a preset.

*Caveat, stated because it changes the diagnosis:* the source checkout's preset definitions and the installed runtime's may differ; the bundle resolution path for this profile could not be confirmed statically. What is proven is that **the recorded profession is not the composition that produced these prompts**. Whether the host failed to mount it, or the installed preset differs, is settled by rendering from source in a real Loader (see §6).

### 1.4 Ownership keys, as stored

| Store | Key form | Distinct values found |
|---|---|---|
| `notebook.json` | `notes`/`links`/`ledger` rows carry `owner`, and the row key is `<owner>/<noteId>` | `standard` — 9 notes, 8 links, 7 ledger rows; `cordis` — 1 ledger row |
| `im_conversation.json` | `rooms.members[]`, `room_members.participant_id`, `messages.author_id` | `human:owner` (7 rooms, 20 messages), `agent:default` (5 rooms, 14 messages), `agent:ptc` (1 room, 2 messages), `agent:minimal` (1 room, 0 messages) |
| `im_coordination.json` | `watermarks` row key `agent:<x>\0<roomId>` | 14 rows over `agent:default` (13) and `agent:ptc` (1) |
| `im_turn.json` | `agent_sessions` key `agent:<x>\0<roomId>`, `runs.agent_id` | 6 mappings, 16 runs |
| `forum.json` | `posts.author`, `comments.author`, `votes.actor`, `notifications.recipient` | `standard` … and `ptc` as a notification recipient |
| `app_pages.json` | — | 381 instances, **0** carry any preset field; 75 of their sessions still have logs |

### 1.5 The sharing the current model already produces

- `agent:default` is a member of **5 rooms** and maps to **5 different sessions** — one identity string, five conversations.
- **296 sessions** share `standard`.
- One notebook namespace (`standard`) holds every note in the deployment.
- One session switched `standard → cordis → standard`; the ledger consequently carries a `cordis` owner row beside the `standard` ones.

---

## 2. Adjudication: what is the durable identity?

Candidates: **profession** (a preset), **seat** (a post somebody occupies), **person**.

A seat would be the right key if the product had handover: one shift leaves, the next takes the same notes and memory. Nothing in this system has that shape — there is no seat entity in any artifact, and the workspace design makes the opposite choice explicitly: `plugins/im/design/modules/agent.md` §5.6 — "离职与复职：离职只写离开时间并清除宿主绑定；复职复用同一身份与记忆，不重建". Departure is a state on a durable identity, not a change of occupant. The one apparently seat-like object in the data, `agent:default` serving five rooms, is not a post; it is the placeholder that stands in when **no identity was ever decided**.

So: **person is durable for data; profession is durable for capability; a session pins the pair.** The churn table is what forces this split.

| Change | Private notes / memory | Room membership | Attribution | Cursor + session map | Composition (tools) | Prompt identity |
|---|---|---|---|---|---|---|
| Person renames | survive | survive (display changes) | survive | survive | unchanged | updates, live |
| Person departs | retained, hidden | retained, visibly marked | retained | retained | n/a | n/a |
| Profession retired | survive | survive | survive | survive (pinned per session) | new sessions refused, old ones frozen | frozen in old sessions |
| Engine swapped | survive | survive | survive | survive | changes | survives |
| Host moved | survive | survive | survive | survive | changes | survives |
| Model changed | survive | survive | survive | survive | changes | survives |
| Person gains / switches profession | survive | survive | survive | pinned per session | changes for new sessions | changes for new sessions |
| Two people share one profession | **must stay separate** | **must stay separate** | **must stay separate** | **must stay separate** | shared — this is the point | **distinct** |

Two cells decide everything. Under profession-as-key, a retired profession orphans every person's data at once, and two colleagues on one profession write into one notebook and one read cursor. Under person-as-key both become non-events, and the only churn that touches data is departure — which is a state change, not a move.

`agent:default` is the migration anchor and the reason this is affordable: it already carries the largest single block of history (5 rooms, 5 sessions, 14 watermarks) under a name that means "nobody", so it can be reinterpreted as a virtual default person without rewriting a row.

---

## 3. The four roles currently carried by one string

| Surface | Identity (who) | Capability (what it can do) | Attribution (who did it) | Ownership (whose data) | What it needs |
|---|---|---|---|---|---|
| Session header `agentPreset` | read as identity by page and notebook code | **this is its real job** | — | — | capability |
| Shipped preset definition (`id/name/description/plugins`) | — | **this is its real job** | — | — | capability |
| `notebook` rows (`owner`, key `<owner>/<id>`) | — | — | — | **this is its real job** | ownership |
| IM `rooms.members` / `room_members` | **this is its real job** | — | — | — | identity |
| IM `messages.author_id` | — | — | **this is its real job** | — | attribution |
| IM `watermarks`, `agent_sessions` | **cursor identity** | pin | — | — | identity + capability |
| IM `runs.agent_id` | — | — | historical attribution | — | attribution |
| `forum` posts / comments / votes / notifications | — | — | **this is its real job** | — | attribution |
| `app_pages.instances` | — | — | — | **owner of a page session** | ownership |
| `system/message` rendering | — | — | — | — | presentation |
| `agent:default` | placeholder for "no identity" | none | — | — | identity |

**Which roles may share one key.** Identity, attribution and ownership may share: they are all statements about the *same person*, and collapsing them is correct. Capability may never share with the other three, because a profession is not a person and regularly has several. Today the single string `standard` simultaneously is a capability id, a notebook owner, a forum author and a room member's identity — the only one of those four jobs it can actually do is the first.

The rule worth writing into the design: **one key may serve identity, attribution and ownership; capability always gets its own.**

---

## 4. Falsification spec

Executable rows live in `probe.mjs`. `must-hold-today` rows guard constraints that already hold; `must-hold-after-implementation` rows are the acceptance set.

| Row | Question | Today | What makes it pass |
|---|---|---|---|
| R1 | No out-of-repo plugin declares a session event type, and every event it appends is in the shipped vocabulary | **PASS** | stays true: this is why a person may not be recorded as a session event (§7) |
| R2 | A session that has a profession records it in the header | **PASS** | stays true |
| R2b | The profession recorded in the header is the composition that produced the rendered prompt | **FAIL** — 0/229 prompts carry it; three professions share one byte-identical prompt | one recorded profession ⇒ a prompt that carries that profession's text, and two different persons never share a prompt hash |
| R3 | Every session binds exactly one person | **FAIL** — 0 sessions carry any person field | every session resolves to one person record |
| R4 | Two sessions under one profession have disjoint ownership namespaces | **FAIL** — 296 sessions, one owner namespace | two persons on one profession, disjoint note sets |
| R5 | Ownership keys live in their own namespace, disjoint from profession ids | **FAIL** — note owners are literally `standard` / `cordis` | owner values are person ids |
| R6 | A departed person stays addressable and is visibly marked | **FAIL** — no departure field anywhere | departed flag + visible marker, data retained |
| R7 | A person change after the first turn is refused | SKIP — no such path exists | refusal on a started session |
| R8 | The rendered system prompt is logged, so identity claims are checkable | **PASS** | stays true; this is the evidence surface |
| R9 | Participant cursors carry the identity dimension, not the capability dimension | **FAIL** — `agent:default` / `agent:ptc` are capability ids | cursor keys are person-scoped |
| R10 | A page session records the identity that owns it, not a fixed placeholder | **FAIL** — 381 instances carry no owner; `app-host` writes `agentPreset "standard"` with no setup | page instance resolves to a person |
| R11 | One person may hold several professions, and a session pins exactly one | **FAIL** — header holds at most one id, nothing can own several | person holds a set; session pins the chosen one |

9 FAIL, 3 PASS, 1 SKIP. Every failing row has an artifact-level fail condition, not an opinion: R2b is a prompt hash, R4/R5 are note owners, R9 is a key shape, R10 is a store field, R3/R6/R11 are absent fields.

Spec status: R1, R2, R8 already run green and must stay green (the probe exits non-zero if a `must-hold-today` row breaks). The other rows run green only after implementation; until then they are the failing-then-passing set, and their evidence fields name exactly which artifact flips.

---

## 5. Reversibility ledger

Sorted by how expensive the decision is to undo. The goal is to keep this list short, not to be brave.

| Decision | Class | Un-migration |
|---|---|---|
| Person is the durable key for notes, memory, membership, attribution, cursors, page ownership | **Irreversible** once new writes land | none cheap: requires a full key rewrite across every store. Mitigation: write `person:<id>` under a resolver from the first byte, so a future `seat:<id>` can be introduced beside it |
| No identity text is ever snapshotted into a durable log; only the person id is referenced | **Irreversible if violated** | a snapshot permanently freezes a name/avatar/story against future edits. This is the one mistake that cannot be repaired |
| A person is not recorded as a session event (no `SessionEventMap` member, no plugin record) | Reversible only by a DSH core change | out of scope while "no core changes" holds; see §7 |
| Ownership keys get their own namespace (`person:`) rather than staying bare | Reversible | strings; a parser plus a one-pass rewrite |
| `agent:default` becomes a virtual default person rather than being deleted | Reversible | alias table can be dropped |
| Legacy `agent:<presetId>` keeps resolving through an alias to that profession's default person | Reversible | drop the alias; the rows are untouched |
| Page instances gain an optional owner field | Reversible | optional field, ignore it |
| Person record fields (`name`, `nickname`, `age`, `avatarUrl`, `story`) | Reversible | additive columns |
| Profession stays a preset / composition, and keeps its id | Reversible | display-only relabel |
| Session pins the profession it started with | Reversible | the header already does this |

The irreversible set reduces to two: **which key new writes use**, and **whether identity text is snapshotted**. Both are decided in the first hour of implementation and neither is decided by any later refactor.

---

## 6. Acceptance: what shows it is right

| Required artifact | Today | How it is produced |
|---|---|---|
| A `system/message` row carrying the identity in the model-visible prompt | **impossible** — 0/229; three professions share one prompt hash | one session whose rendered prompt contains the person's name and story; record its sha1 and confirm no other person shares it. The anti-artifact to beat is `ccad17c1` |
| A snapshot gate that reddens when the binding is dropped | not present | keyless recorded-session snapshot in the harness (`pnpm run test:snapshot`); removing the person binding must change the recorded prompt and fail the snapshot |
| A real-loader composition test | not present | boot the web bundle from source through `packages/test-support/loader-smoke`; assert the person row mounts in the agent scope, `leakedServices()` is empty, and the rendered prompt matches the snapshot |
| Repo gates green | `pnpm check:plugins` PASS (78 plugin + 56 workspace manifests); `pnpm check:bundles` PASS | `pnpm -r typecheck`, harness `doc-sync`, `test:snapshot` at implementation; unchanged by this round, which adds no package source |

---

## 7. Constraints the repository already froze

Read before proposing anything; each one closes a door.

- **Out-of-repo plugins must not declare session events.** A `SessionEventMap` member yields a type absent from the shipped `KNOWN_SESSION_EVENT_TYPES`; `validateStoredEvents` then refuses the entire log unless the event is marked `ignorable`. The one first-party writer of that marker (`appendPluginRecord`) is restricted to `packages/experimental/` by a repo gate, and the note states records "survive a format migration only on a best-effort basis, and a release package must not keep state that an upgrade can drop" (`.agents/notes/implemented/architecture/2026-08-30-retain-ignorable-external-session-events.md`). Therefore a person is **not** a session event and **not** a projection over one: it lives in plugin storage, and the log's own evidence is the `system/message` rendering.
- **A second writable identity source was already rejected** — "Two writable sources would compete for an identity and require precedence, migration and editing rules" (`2026-09-18-declarative-agent-presets.md`). A person must not become a competing *preset* source; it is a different axis.
- **Request-level persona is closed by design and by runtime.** `tool-subagent` rejects `persona` / `toolFilter` at load (`2026-10-09-preset-owned-subagent-composition.md`). A per-person persona therefore must not re-enter through a request field; the admissible seam is a prompt section registered on the agent scope, which already has a live precedent in `dsh-superagent`.
- **Renaming a preset is a session-format migration** — it must cover the creation header and every selection event (`2026-08-31-released-session-format-migrations.md`). Profession ids are therefore worth treating as permanent.
- **`dsh-persona` is scope-only**; mounting it globally collides with the prompt registry and fails loud. Per-person identity must be mounted at agent scope.
- **Preset rows have no hidden flag**; visibility is expressed through name and description (`plugins/dsh-superagent/cordis.patch.yml`). That is precisely why "who is this for" leaked into a capability field.

---

## 8. Not settled by this round

1. **Whether the recorded profession was mounted or the installed preset simply differs.** §1.3 proves the former is not what spoke; it does not say which of the two causes applies. A source-rendered prompt from a real Loader settles it.
2. **Seat, if handover ever ships.** The churn table says person. If a shift-handover product appears, the notes and memory would have to move to the seat, and that is the expensive rewrite this ledger tries to defer — the resolver indirection is the hedge.
3. **Avatar storage.** URLs only, per the constraint; nothing here tests a broken or missing URL, which needs a stated fallback (initial tile, matching today's avatar component).
4. **Where the person list is rendered.** The core conversation hero owns a `single` slot; a second occupant cannot be added there without a core change. The product surface that can carry person selection today is the plugins' own pages and the IM panel.
5. **Migration order for `agent:<presetId>`.** Alias-then-backfill is assumed but not proven; the 8 watermark room ids with no surviving room rows show the store is already partially dangling, so a rewrite pass must tolerate missing parents.
