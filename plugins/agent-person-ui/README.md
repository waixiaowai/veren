# @veren/agent-person-ui

The web page for agent persons: a sidebar panel listing every person as an
avatar card (name, nickname, professions, profile-only age, story, departed
mark), with create, edit, depart and restore writing through the same
`agent-person` Remote endpoints the Host facade exposes.

Use when a human must manage who sessions run as. Skip it when persons are
managed by other means.

## What it does

- Mounts the `agent-person` Remote namespace in the browser by hand
  (`createTypertRemoteInfo`, the notebook-ui precedent — this package lives
  outside the Harness checkout).
- Registers one `main` panel slot and one sidebar entry; the panel reads a
  single observable that republishes after every successful write.
- Avatar renders the URL when present, falling back to the initial tile; age
  and story are display-only here — the prompt never sees them.
- All copy is locale-owned (`agentPerson` namespace, zh/en).

## Install

Installed as part of the `@veren/agent-person-bundle` profile composition (the
bundle inserts this row next to the host plugin), or alone via
`dsh plugin --profile web add <path>/plugins/agent-person-ui`. Rebuild the
bundle (`pnpm --filter @veren/agent-person-ui build`) before probing a live
server — the registry serves `lib/client.js`, not sources.

## Known limitations and deferred work

- Choosing who a *new* session runs as (the picker) is deferred; this panel
  manages the roster.
- The component renders in the GUI test tier (`pnpm run test:gui` at assembly);
  this package's own suite covers the source's publication discipline only.
