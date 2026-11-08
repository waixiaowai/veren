# @veren/game-runner

The host side of the playable game: it turns a persistent goal into **real work** —
a restricted Agent session created or resumed through the host's own session path,
one work message delivered, persistence confirmed, and the accepted files verified
deterministically. It also mounts a small `/game/api` JSON surface, so a goal can
be started and inspected without any browser page.

## When to use it

Use it when a deployment must run game goals for real. Skip it when only the
kernel's tables or its vocabulary are needed — that is
[`@veren/game-kernel`](../game-kernel/README.md) and
[`@veren/game-domain`](../../packages/game-domain/README.md).

## What it owns

| Unit | Responsibility |
| --- | --- |
| `GameRunnerService` | one `ctx.gameRunner`: owns the worker and the verifier, starts and dispatches goals |
| `HostWorker` | creates or resumes a restricted Agent session, installs the run's equipment, delivers one work message, flushes it |
| `tool-scope` | derives the run's tool surface, installs each equipped capability's real DSH tool plugin into the agent scope, proves the declared tools and restricts the rest |
| `tool-plugins` | maps each bound package name to the real plugin module this deployment ships |
| `planner` | turns a goal into the persisted acceptance and run plan, including the skill-unlocked content checks |
| `FileVerifier` | judges a run against its acceptance items: every named file must exist, be non-empty, and satisfy its declared `contains:` / `json-field:` rules |
| `mountRunnerHttp` | the `/game/api` routes, mounted only when the deployment has a web server |

The worker never declares success: observation and verification are separate
steps, and an acceptance item that is not a file claim fails with an explicit
"needs human" evidence line instead of a guess. A run whose tool surface cannot be
made real — a missing equipped capability, an unloadable package, a plugin that
registers different tools, a refused restriction — fails before any work is
delivered, so an unknown capability is never silently granted.

## The JSON surface

| Method | Route | What it does |
| --- | --- | --- |
| `POST` | `/game/api/goals` | create, activate and dispatch one goal in one call |
| `GET` | `/game/api/goals/:id` | read one goal |
| `GET` | `/game/api/runs/:id` | read one run |
| `POST` | `/game/api/runs/:id/verify` | verify one finished run |
| `POST` | `/game/api/tick` | claim and dispatch the next eligible run |

## Configuration

| Key | Default | Meaning |
| --- | --- | --- |
| `preset` | `standard` | the host preset that provides the session's birth tools |
| `cwd` | `process.cwd()` | base workspace when a goal names none |
| `provider` / `model` | empty | optional overrides for the work session |
| `apiToken` | empty | operator token for writes; empty refuses every write |
| `allowAnonymous` | `false` | explicit insecure dev mode: anonymous writes, announced in the log |
| `browserSessionAuth` | `false` | accept the DSH shell's own authenticated browser cookie for writes |

No token is shipped in the bundle: the operator token is a deployment secret that
belongs in the profile's own configuration, and a browser that already signed in
to the shell needs no token at all.

## Development

```bash
pnpm --filter @veren/game-runner build
pnpm --filter @veren/game-runner typecheck
pnpm --filter @veren/game-runner test
```
