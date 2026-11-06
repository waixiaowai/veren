# @veren/harness2

A DSH plugin that mounts the **three read-only core domains** of the Harness²
experiment console as injectable services. It rebuilds a queryable read model
from CLI-produced run artifacts and never writes new facts.

> Scope: the design docs' **core domains only** — `catalog`, `recursion`,
> `score`. The peripheral modules (`gateway`, `stream`, `launch`, `harness`,
> `browse`, `export`) are intentionally **not** part of this plugin.

## When to use it

Use it when a DSH composition must expose the Harness² console's core read
model over a runs-root of experiment artifacts, so that pages can answer
"what ran", "why was this harness adopted", and "can these numbers be trusted".
Skip it when you only need the peripheral modules, or a different experiment
backend.

## What it provides

It is a `Plugin.Object` (`apply`) that registers three services on the host
context under `@veren/core` tokens:

- service: `harness2-catalog`（the fact entry — scan-and-normalize, namespace
  parsing, identity consistency, state derivation, incremental reindex, atomic
  snapshot + change notify, consistency report; seven functions）
- service: `harness2-recursion`（process reconstruction — stage nodes, lineage
  via three evidence kinds, evidence comparison, adoption attribution with
  `id_map` authoritative, reflection, unavailable-fields list; six functions）
- service: `harness2-score`（measurement — alignment, denominator, aggregation,
  spend, eight warnings, baseline comparison, comparison matrix; seven functions）

Dependency direction is one-way: `recursion` and `score` consume `catalog`;
`catalog` depends only on the runs-root artifacts. All three are read-only —
the console never modifies the runs root (design invariant "只读优先").

## Configuration

Config is defined with `@deepseek-ai/schemastery` (repo rule). It declares only
where to read and the default page size; every caliber fact (bench / substrate /
mode / k / seed) comes from the artifacts' `config.json`, never from config.

```yaml
# cordis.patch.yml
- insert:
    - id: harness2
      name: '@veren/harness2'
      config:
        runsRoot: '/absolute/path/to/runs'   # absolute runs root (required)
        defaultLimit: 50                     # list page size, 1–200
```

An empty `runsRoot` fails loud at apply time (`RUNS_ROOT_NOT_CONFIGURED`) —
it never degrades to a silently empty console.

## Install

Install the bundle into a profile (the plugin declares
`dsh.bundle.patch`, so it loads as a profile layer):

```bash
pnpm --dir deepseek/deepseek-harness dsh plugin --profile web add <path-to>/plugins/harness2
```

With the stable test node conventions, ensure `DSH_HOME` points at the dev
home, never `~/.dsh`.

## Consuming a service

```ts
import type { CatalogService } from '@veren/harness2'
import { CatalogToken } from '@veren/harness2'

// inject: ['harness2-catalog'] in a consumer plugin, then:
const catalog = ctx.get(CatalogToken)   // or the merged ctx.harness2Catalog
const units = catalog.listUnits({ bench: 'lab', limit: 50 })
const episode = catalog.getEpisode(units.items[0].unitId, taskSlug)
```

`recursion.project(unitId, taskSlug, mode)` returns a full or partial
`RecursionProjection`; `score.summarize(unitId)` returns `ScoresResponse` with
`summaries`, `warnings`, `base`, `identity`, `generatedAt`.

## Design invariants honored

1. Single source of truth — every number traces back to a file and a line.
2. Calibers never merge — mismatched `config.json` is exposed, not silently combined.
3. Ungraded ≠ zero — failed judgments are listed separately, never scored as 0.
4. Budget identity — `R == 4k` and `P == 3k`; a drift is a warning, not a fix.
5. Read-only first — the runs root is never written.
6. No guessing where evidence is thin — missing fields carry reason codes.

## Development

```bash
pnpm --dir plugins/harness2 run build       # tsc → dist/ (prepack runs this)
pnpm --dir plugins/harness2 run typecheck   # tsc --noEmit
pnpm --dir plugins/harness2 run test        # vitest *.spec.ts
```

Source files follow the repo rules: bilingual comments, one responsibility per
file, files under 300 lines, function bodies under 30 lines, local imports with
`.ts` suffixes, and full ESM / NodeNext.

See [README.cn.md](./README.cn.md) for the Chinese manual.
