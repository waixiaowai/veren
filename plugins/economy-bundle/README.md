# @veren/economy-bundle

A configuration-only DSH profile bundle that installs and composes the agent economy in one step:
the shared ORM connection, the Host service (`@veren/economy`), its application pages
(`@veren/economy-app`) and its Web panel (`@veren/economy-ui`).

Use it when a profile should get the whole economy from one install — the ledger, escrow, quests,
settlement, market, rights, production, policy, patron budgets, discussion, evolution and connector,
plus the ten application pages and the browser panel. Skip it when only the Host service is wanted,
or when these rows are composed by hand in a profile patch.

## What the patch inserts

`cordis.patch.yml`, in dependency order:

| Row id | Package | Why this order |
| --- | --- | --- |
| `veren-orm` | `@veren/orm/cordis` | opens `economy.sqlite`; the economy service's only hard inject is `verenOrm`, and the connection registers its own dialect |
| `economy` | `@veren/economy` | the Host service; mounts `/economy/api/*` when the host has a web server |
| `economy-app` | `@veren/economy-app` | ten pages and 28 page-scoped tools; hard-injects `apps` and `economy` |
| `economy-ui` | `@veren/economy-ui` | the browser panel; reads the HTTP surface |

Application-framework rows (`app-registry`, `page-registry`, `task-center`, `app-host`, `app-host-ui`)
are **not** inserted here. The bundle depends on `@veren/app-host-bundle`, which owns them, so any
number of application bundles can be installed together without double-inserting a row.

## One database per profile

The row id `veren-orm` is shared with every bundle that opens a database. A profile has one
DataSource, so a second row with the same id replaces the first rather than adding a connection —
both table sets then live in whichever database file the surviving row names. Do not install two
bundles that each expect a separate database.

## Install

```bash
# from the stable test node (source checkout, never ~/.dsh)
$env:DSH_HOME='C:\Users\imeep\Documents\cursour\deepseek\.dsh'
pnpm --dir deepseek\deepseek-harness dsh plugin --profile web add <path-to-this-package>
```

The bundle ships no runtime code; `dist`/`lib` are not needed. Member packages are ordinary
dependencies and carry no bundle declaration of their own, so the plugin manager toggles the whole
stack as one row.

## Tests

```bash
pnpm --filter @veren/economy-bundle test
```

The specs pin the `dsh.bundle.patch` declaration, the published patch file, the row order, the ORM
row's database, and the framework-row ownership rule.

## Related

- `@veren/economy` — the Host service and its HTTP surface.
- `@veren/economy-app` — pages and page-scoped tools.
- `@veren/economy-ui` — the browser panel.
- `docs/economy/` — the design and its acceptance evidence.
