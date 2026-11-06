# Agent identity: adjudication and falsification

**Question.** Preset should mean *a kind of person / a profession*. A person should have a name, nickname, age, avatar and story. What must change — and what must be decided before anything changes?

**Answer.** The preset definition needs no change. What is missing is the layer every existing data key already assumes: a durable **person**. `agentPreset` is a capability label that has been conscripted into serving as identity, attribution and ownership. The profession's effect on the prompt is real but consists of **one sentence shared by every profession** — in 229 real renders, sixteen distinct prompts exist and three of them are shared across *different* professions, including one shared by a profession and no profession at all.

Reproduce with `node research/agent-identity/probe.mjs --json research/agent-identity/out/census.json`.

---

## 0. How these artifacts have to be read

Three traps, all hit during this round. Two of them produced a wrong answer first.

**Trap 1 — the display layer rewrites prompt sentences.** This machine's read path renders `You are an AI agent powered by DeepSeek Harness.` and `You are a worker.` as `You are a helpful AI assistant.` when text is shown back through a tool result. An early pass of mine counted that rendered string and concluded the preset persona was present. All counts below come from raw decompressed bytes in Node.

**Trap 2 — session logs are multi-frame zstd.** `session.v4.jsonl.zstd` holds one frame per append; `zstdDecompressSync` decodes only the first, so a 48 KB log reads as its 216-byte header. The probe splits on the zstd magic: 0 frame failures, 0 line failures across 331 logs.

**Trap 3 — the source tree is being edited while you measure it.** During this round, `packages/bundle/web-app/presets/standard.patch.yml` held two different persona prefixes two minutes apart, and both repositories are dirty (base repo 89 entries, harness 17, `HEAD` = `fcc0ad4621`). Therefore: every quoted prompt below is byte-level from the log, every assertion about *source* is timestamped, and the identity markers are recorded as two separate variants — what was rendered at sample time versus what the current source says. A marker written against `HEAD` and compared to month-old logs will silently invert your conclusion. It inverted one of my rows.

**What this cost and bought.** My first spec contained a row asserting the profession never reaches the prompt. A real-Loader render falsified it: mounting `standard` produces a prompt beginning `You are a helpful AI assistant.` The row was wrong, not the system. The corrected split — *the seam works* versus *the professions are indistinguishable* — is stronger and is what §4 now tests.

---

## 1. Census

### 1.1 Scale

| Metric | Value |
|---|---|
| Session logs | 331 files, 331 unique header ids, no duplicates, 7 workspace slugs |
| Decoded / failed | 331 / 0 frames, 0 lines |
| Events | 21,657 |
| Sessions with a rendered prompt | 229 (259 `system/message` events) |
| Distinct rendered prompts | **16** |
| Shipped professions on this node | `standard`, `ptc`, `minimal`, `cordis` |

### 1.2 Recorded profession

| `header.agentPreset` | Sessions |
|---|---|
| `standard` | 296 |
| absent (`null`) | 32 |
| `ptc` | 1 |
| `dsh-superagent-router` | 1 |
| `dsh-superagent-worker` | 1 |

Header keys are fixed at eight (`type, version, id, createdAt, cwd, isSeeded, delegationDepth, agentPreset`). **No person-shaped key exists in any header.** A scan of all event keys yielded 37 person-like paths, every one structural (`message.role`, `tool.name`, `job.owner` = a session id, tool JSON-schema parameters). Zero name, nickname, persona or avatar fields.

### 1.3 What the prompt actually says

Real Loader render, source checkout, clean composition (this round's controlled comparison):

| Agent | Rendered prompt | Tools |
|---|---|---|
| mounted `standard` | 6,254 chars, 24 sections, begins `You are a helpful AI assistant.` **twice** (`harness:identity`, then `deployment:persona-prefix`) | 32 |
| mounted `minimal` | **46 chars**: `You are a helpful software engineer assistant.` (its persona sets `complete: true`) | minimal set |
| no preset | 2,747 chars, no `tool:*` sections | 1 (`working_directory`) |

So the seam works: a profession's persona does reach the model, and the preset is what supplies the tool surface. The finding is not that the profession is mute; it is what it says.

In the 229 historical renders, byte level:

| Marker | Sessions |
|---|---|
| `harness:identity` — `You are an AI agent powered by DeepSeek Harness.` | 228 |
| `deployment:persona-prefix` (profession) — `You are a coding agent powered by the <model> model.` | 228 |
| Current source variant — `You are a helpful AI assistant.` | 0 (the string in force then was different) |
| Plugin-installed section — `[dsh-superagent prompt revision` | 2 |

Verbatim head, `standard`, `session-c0a3854a-…`:

```
You are an AI agent powered by DeepSeek Harness.

You are a coding agent powered by the global:deepseek-v4.1-flash-sg model.

Tokens prefixed with the at-sign are paths the user explicitly referenced. …
```

And the decisive measurement: of 16 distinct prompt hashes, **three are shared across different recorded professions**.

| Prompt hash | Sessions | Professions sharing it |
|---|---|---|
| `ccad17c13b3e` | 19 | `standard`, `ptc`, **and no profession at all** |
| `b385517dcedd` | 116 | `standard`, none |
| `ae13c6d43f68` | 34 | `standard`, none |

The only genuinely differentiated self in the corpus is the single `dsh-superagent-router` session (44,319 chars, beginning `[dsh-superagent prompt revision 0]`), and it was installed by a plugin calling `systemPrompt.section()` on the agent scope — not by a profession.

**What this means.** The profession contributes one sentence that no profession has differentiated, parameterised only by model name. Having a profession and having none render identically. So "preset = a person" was never true at the prompt level; it was true only at the key level, where the same string is also a notebook owner and a forum author.

### 1.4 Ownership keys, as stored

| Store | Key form | Values found |
|---|---|---|
| `notebook.json` | row key `<owner>/<noteId>`, row field `owner` | `standard` — 9 notes, 8 links, 7 ledger rows; `cordis` — 1 ledger row |
| `im_conversation.json` | `rooms.members[]`, `room_members.participant_id`, `messages.author_id` | members: `human:owner` 7, `agent:default` 5, `agent:ptc` 1, `agent:minimal` 1, one human person 1 · authors: `human:owner` 20, `agent:default` 14, `agent:ptc` 2 |
| `im_coordination.json` | watermark row key `agent:<x>\0<roomId>` | 14 rows: `agent:default` 13, `agent:ptc` 1 |
| `im_turn.json` | `agent_sessions` key `agent:<x>\0<roomId>`; `runs.agent_id` | 6 mappings, 16 runs |
| `forum.json` | `posts.author`, `comments.author`, `votes.actor`, `notifications.recipient` | `standard` throughout; `ptc` as a notification recipient |
| `app_pages.json` | — | 381 instances, **0** carry any preset field; 75 of their sessions still have logs |

### 1.5 Sharing the current model already produces

- `agent:default` is a member of **5 rooms** and maps to **5 sessions** — one identity string, five conversations.
- **296 sessions** share `standard`; **all 9 notes** live in one namespace.
- One session switched `standard → cordis → standard`; the ledger consequently holds a `cordis` owner row beside the `standard` ones.

---

## 2. Adjudication: what is the durable identity?

Candidates: **profession**, **seat**, **person**.

A seat would win if the product had handover — one shift leaves, the next takes over the same notes and memory. Nothing here has that shape: no seat entity appears in any artifact, and the workspace design chose the opposite in `plugins/im/design/modules/agent.md` §5.6 — "离职与复职：离职只写离开时间并清除宿主绑定；复职复用同一身份与记忆，不重建". Departure is a state on a durable identity, not a change of occupant. The one object that looks seat-like, `agent:default` serving five rooms, is not a post; it is the placeholder that stands in when nobody was ever decided.

**Verdict: person is durable for data, profession is durable for capability, a session pins the pair.**

| Change | Notes / memory | Room membership | Attribution | Cursor + session map | Composition | Prompt identity |
|---|---|---|---|---|---|---|
| Person renames | survive | survive (label changes) | survive | survive | unchanged | updates, live |
| Person departs | retained, hidden | retained, marked | retained | retained | n/a | n/a |
| Profession retired | survive | survive | survive | survive (pinned) | new sessions refused, old frozen | frozen in old sessions |
| Engine swapped | survive | survive | survive | survive | changes | survives |
| Host moved | survive | survive | survive | survive | changes | survives |
| Model changed | survive | survive | survive | survive | changes | survives |
| Person gains / switches profession | survive | survive | survive | pinned per session | changes for new sessions | changes for new sessions |
| Two people share one profession | **stay separate** | **stay separate** | **stay separate** | **stay separate** | shared — the point | **distinct** |

Two cells decide everything. Under profession-as-key a retired profession orphans every person's data at once, and two colleagues on one profession write into one notebook and one read cursor. Under person-as-key both become non-events; the only churn touching data is departure, which is a state change, not a move.

`agent:default` is the migration anchor: it already carries the largest block of history (5 rooms, 5 sessions, 14 watermarks) under a name that means "nobody", so it can be reinterpreted as a virtual default person without rewriting a row.

---

## 3. The four roles currently carried by one string

| Surface | Identity | Capability | Attribution | Ownership | Needs |
|---|---|---|---|---|---|
| Session header `agentPreset` | read as identity by page and notebook code | **real job** | — | — | capability |
| Shipped preset definition | — | **real job** | — | — | capability |
| `notebook` rows | — | — | — | **real job** | ownership |
| IM `rooms.members` / `room_members` | **real job** | — | — | — | identity |
| IM `messages.author_id` | — | — | **real job** | — | attribution |
| IM `watermarks`, `agent_sessions` | cursor identity | pin | — | — | identity + capability |
| IM `runs.agent_id` | — | — | historical | — | attribution |
| `forum` posts / comments / votes / notifications | — | — | **real job** | — | attribution |
| `app_pages.instances` | — | — | — | owner of a page session | ownership |
| `system/message` render | — | — | — | — | presentation |
| `agent:default` | placeholder for "no identity" | none | — | — | identity |

**Rule: one key may serve identity, attribution and ownership; capability always gets its own.** Today `standard` is simultaneously a capability id, a notebook owner, a forum author and a room member's identity — and the only one of those four jobs it can actually do is the first.

---

## 4. Falsification spec

`must-hold-today` rows guard constraints that already hold; `must-hold-after-implementation` rows are the acceptance set. Current result: **4 PASS, 8 FAIL, 1 SKIP**; the probe exits non-zero if a `must-hold-today` row breaks.

| Row | Question | Today | Pass condition |
|---|---|---|---|
| R1 | No out-of-repo plugin declares a session event type, and every event it appends is in the shipped vocabulary | **PASS** | stays true — this is why a person may not be a session event (§7) |
| R2 | A session that has a profession records it in the header | **PASS** | stays true |
| R2b | The profession's declared persona text reaches the rendered prompt | **PASS** | stays true — the seam to extend already works |
| R2c | Two different professions render distinguishable prompts | **FAIL** — 16 hashes; `standard`/`ptc`/no-profession share three of them | any two professions ⇒ different hashes; no profession-free session shares a profession's hash |
| R3 | Every session binds exactly one person | **FAIL** — 0 person fields in 331 headers | every session resolves to one person |
| R4 | Two sessions under one profession have disjoint ownership namespaces | **FAIL** — 296 sessions, one namespace | two persons on one profession, disjoint note sets |
| R5 | Ownership keys live apart from profession ids | **FAIL** — owners are literally `standard`, `cordis` | owner values are person ids |
| R6 | A departed person stays addressable and visibly marked | **FAIL** — no departure field anywhere | departed flag + marker, data retained |
| R7 | A person change after the first turn is refused | SKIP — no such path | refusal on a started session |
| R8 | The rendered prompt is logged, so identity claims are checkable | **PASS** | stays true — the evidence surface |
| R9 | Participant cursors carry the identity dimension, not the capability dimension | **FAIL** — `agent:default`, `agent:ptc` are capability ids | cursors keyed by person |
| R10 | A page session records the identity that owns it, not a fixed placeholder | **FAIL** — 381 instances carry no owner; `app-host` writes `agentPreset "standard"` with no setup | page instance resolves to a person |
| R11 | One person may hold several professions, and a session pins one | **FAIL** — header holds at most one id | person holds a set; session pins the chosen one |

Each failure names a concrete artifact — a prompt hash, a note owner, a key shape, a store field — not a judgement. The failing-then-passing set is exactly R2c and R3–R11.

---

## 5. Reversibility ledger

Ordered by cost to undo. The point is to keep the irreversible set short.

| Decision | Class | Un-migration |
|---|---|---|
| Person is the durable key for notes, memory, membership, attribution, cursors, page ownership | **Irreversible** once new writes land | none cheap: full key rewrite across every store. Hedge: write `person:<id>` behind a resolver from the first byte, so a future `seat:<id>` can sit beside it |
| No identity text is ever snapshotted into a durable log; only the person id is referenced | **Irreversible if violated** | a snapshot permanently freezes name/avatar/story against future edits — the one unrepairable mistake |
| A person is not recorded as a session event or projection over one | Reversible only by a DSH core change | out of scope while "no core changes" holds (§7) |
| Ownership keys get their own namespace rather than staying bare | Reversible | strings; a parser plus one rewrite pass |
| `agent:default` becomes a virtual default person rather than being deleted | Reversible | drop the alias table |
| Legacy `agent:<presetId>` keeps resolving through an alias to that profession's default person | Reversible | drop the alias; rows untouched |
| Page instances gain an optional owner field | Reversible | optional field, ignore it |
| Person fields (`name`, `nickname`, `age`, `avatarUrl`, `story`) | Reversible | additive columns |
| Profession stays a preset/composition and keeps its id | Reversible | display-only relabel |
| Session pins its starting profession | Reversible | the header already does this |

The irreversible set reduces to two: **which key new writes use**, and **whether identity text is snapshotted**. Both are decided in the first hour and neither is decided by any later refactor.

---

## 6. Acceptance: what shows it is right

| Required artifact | Status | How it is produced |
|---|---|---|
| A `system/message` row carrying identity in the model-visible prompt | **impossible today** — R2c: three hashes shared across professions | one session whose rendered prompt contains the person's name and story; record its sha1 and confirm no other person shares it. The artifact to beat is `ccad17c13b3e` |
| A snapshot gate that reddens when the binding is dropped | not present | keyless recorded-session snapshot (`pnpm run test:snapshot`); dropping the binding must change the recorded prompt and fail |
| A real-loader composition test | **produced this round, not yet a committed test** | clean `dsh-base` + `dsh-web-app` boot from source: `list` = 4 professions; inventory rows 28/29/9/29; `resolve` no `broken`; `readDocument` shows the persona row accepts only `prefix/suffix/complete/includeRuntimeContext`; a deliberately broken row reports `never started` through both `list` and `resolve`; two agents on one profession share **one** revision (4 revisions total, not 5) and `leakedServices` is `[]` everywhere; two rendered prompts captured (6,254 and 46 chars) |
| Repo gates green | `check:plugins` PASS (78 plugin + 56 workspace manifests) · `check:bundles` PASS · `pnpm -r typecheck` PASS (exit 0) · `doc-sync` 41/43 · `test:snapshot` not completed | the two `doc-sync` failures are environmental on this host: a symlink `EPERM` in `project-doc-site.spec.ts`, and `verify-cli-help`, which exits 0 standalone but is reported failed by the aggregator under this shell. Both were measured on the dirty tree described in §0, so treat them as this host's baseline, not a regression |

---

## 7. Constraints the repository already froze

- **Out-of-repo plugins must not declare session events.** A `SessionEventMap` member yields a type absent from the shipped `KNOWN_SESSION_EVENT_TYPES`; `validateStoredEvents` then refuses the whole log unless the event is `ignorable`. The one first-party writer of that marker is restricted to `packages/experimental/`, and such records "survive a format migration only on a best-effort basis" — "a release package must not keep state that an upgrade can drop" (`.agents/notes/implemented/architecture/2026-08-30-retain-ignorable-external-session-events.md`). A person therefore lives in plugin storage; the log's own evidence is the `system/message` render.
- **A second writable identity source was already rejected** — "Two writable sources would compete for an identity and require precedence, migration and editing rules" (`2026-09-18-declarative-agent-presets.md`). A person must not become a competing *preset* source; it is a different axis.
- **Request-level persona is closed**, by design and at runtime (`2026-10-09-preset-owned-subagent-composition.md`; `tool-subagent` rejects `persona` at load). The admissible seam is a prompt section on the agent scope — the one precedent that already works in this corpus.
- **Renaming a preset is a session-format migration** covering the header and every selection event (`2026-08-31-released-session-format-migrations.md`). Treat profession ids as permanent.
- **`dsh-persona` is scope-only**; mounting it globally collides with the prompt registry and fails loud.
- **Preset rows have no hidden flag**; visibility is expressed through name and description — which is why "who is this for" leaked into a capability field.

---

## 8. Not settled by this round

1. **Whether the source revision of a persona is what production ran.** Settled in one direction (the seam works, and the rendered string differed from current `HEAD`), not in the other: the exact persona revision in force during the 296 `standard` sessions is not recoverable from the logs alone — only its text is, and that text is what a person layer would have to extend.
2. **Seat, if handover ever ships.** The churn table says person. If shift handover becomes a product requirement, notes and memory must move to the seat, which is the expensive rewrite the resolver indirection is meant to defer.
3. **Avatar failure behaviour.** URLs only, by constraint; nothing here tests a broken or missing URL, which needs a stated fallback matching today's initial-tile avatar.
4. **Where person selection is rendered.** The core conversation hero owns a `single` slot; a second occupant needs a core change. The surfaces that can carry it today are the plugins' own pages and the IM panel.
5. **Migration order for `agent:<presetId>`.** Alias-then-backfill is assumed, not proven: 8 watermark room ids have no surviving room rows, so a rewrite pass must tolerate missing parents.
6. **`test:snapshot` on this host.** Not completed in this round, so the "gate reddens" half of acceptance rests on the harness design rather than an observed red.
