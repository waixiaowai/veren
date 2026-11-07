# @veren/game-bundle

Configuration-only bundle that installs the playable game's **runnable kernel** in
one profile layer:

1. `@veren/game-kernel` — persistent goals, durable runs, lease scheduling,
   restart recovery, append-only run events;
2. `@veren/game-runner` — real `HostWorker` (creates or resumes a restricted Agent
   session through the host's own path, delivers one work message, confirms
   persistence), deterministic file verifier, and the `/game/api/*` trigger surface.

It owns no runtime code: each `insert` row resolves by package name from the
bundle's dependencies, so the kernel and its runner can be toggled together.

## Install

```bash
pnpm --dir deepseek/deepseek-harness dsh plugin --profile web add <repo>/plugins/game-bundle
```

The profile must already provide `verenOrm` (any bundle that opens the shared ORM
connection, such as the app-host or economy bundle does). The kernel injects it,
then opens `game-kernel.sqlite` itself because a YAML ORM row cannot declare the
kernel's entity objects.

## Use

```bash
curl -X POST http://127.0.0.1:3080/game/api/goals \
  -H 'content-type: application/json' \
  -d '{"title":"write summary","description":"read notes and write summary.md",
       "acceptance":["summary.md"],"workspace":"<absolute workspace>"}'
```

The call creates the goal, activates it, claims the run, creates/resumes a real
Agent session with the configured `standard` preset, delivers the work message and
records `dispatched`. `GET /game/api/runs/:id` shows the durable state;
`POST /game/api/runs/:id/verify` runs the deterministic file check and completes or
fails the run. Verdicts are recorded as evidence; the model's own "done" is not a
verdict.

## In-shell panel

The bundle also inserts `@veren/game-ui`: a Game main panel and sidebar entry in
the DSH shell. The panel reads `/game/character/api` and `/game/api`, shows
quests (take and dispatch a real run), the player market and real run metrics,
and sends `x-game-token` on writes. Open the sidebar item **Game** after a
restart; the standalone page stays available at `/game/character/api/ui`.

## Production browser authentication

Set `browserSessionAuth: true` on `game-character` and `game-runner` to accept the
DSH shell's own authenticated browser session on the game's write surface. The
plugins read the host's `client-connection/browser-session` signing secret through
`ctx.credentials` and verify the signed `dsh-auth-*` cookie (`@veren/game-auth`),
so a browser already signed in to the GUI no longer needs a pasted token. The
operator token stays supported for scripts; leave the option off when only tokens
should write.
