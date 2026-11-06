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
- Renders in a centered column inside the shell's main panel. Every control is
  a DSH primitive (`Button`, `Input`, `Tag`) and the create/edit form opens in a
  DSH `Modal`, which supplies the mask, elevation, Escape handling, initial
  focus and focus return; only layout lives in this package's two style sheets.
- Styles with `--dsw-*` design-system tokens only (`ui-theme` owns them):
  semantic colour aliases, the radius scale, the typography roles and the
  elevation shadows. Neutral borders draw at 0.5px and hover styles sit under
  `@media (hover: hover)`, per the Harness web styling reference.
- Offers the roster's own professions plus the deployment's agent presets, read
  from the Host's `agentPresets` namespace — an empty roster still has choices.
- Avatar renders the URL when present, falling back to the initial tile; age
  and story are display-only here — the prompt never sees them.
- All copy is locale-owned (`agentPerson` namespace, zh/en).

## Wire contract

The Host methods compile without TypeScript metadata, so the Gateway derives
each endpoint's parameter list from the method signature and matches the wire
`args` object exactly: every endpoint takes one `request` field carrying the
whole business object. `src/client/remote.ts` mints that parameter in one
factory and `tests/remote.spec.ts` pins the descriptor — a contribution that
disagrees is refused with `gateway/arguments-invalid` and the panel shows a load
error with no roster.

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
  this package's own suite covers the descriptor and the source's publication
  discipline only.
