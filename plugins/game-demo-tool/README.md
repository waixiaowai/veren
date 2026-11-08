# Game Demo Tool

A **real, installable DSH tool plugin** created by author A (Game Tester) for the plugin-author economy acceptance. It is not a stub: installing the package registers one model-facing tool on the host registry, the shop receives a product draft from the installed fact, a trial or licensed Run really assembles this module into the agent scope, and one tool call shows which version actually ran.

[中文文档](./README.cn.md)

## What it contributes

- tool: `demo_assemble` — one required argument `topic`, answered as `v1:<topic>` (0.1.0) or `v2:<topic>` (0.2.0).
- A player-visible capability declaration exported as `metadata` (title, summary, author, tools, one skill method, permissions, DSH range, version changes, upgrade advice).
- One activation log line: `game-demo-tool: Demo assembler v<version> ready (tool demo_assemble)`.

The tool body is a pure function of its arguments and the **behavior version baked into the build**. That is the whole point: two installed versions answer differently, so the upgrade from 0.1.0 to 0.2.0 is observable in the model's own tool result instead of in a changelog.

## Package layout

| Path | Meaning |
| --- | --- |
| `src/index.ts` | Plugin entry: `name`, `Config` schema, `inject`, `apply`; owns `BEHAVIOR_VERSION` |
| `src/tool.ts` | `demo_assemble` definition, body and registry registration |
| `src/metadata.ts` | Player-visible capability declaration |
| `src/contract.ts` | Shared constants: tool name, DSH range, behavior prefixes |
| `cordis.patch.yml` | The loader row a profile gets when this bundle is installed |
| `tests/tool.spec.ts` | Real Cordis + real tool-registry registration/schema/behavior/cleanup |
| `scripts/game/demo-tool-version.mjs` (repo root) | Switch behavior between 0.1.0 and 0.2.0 and rebuild |

## Install (operator, on the stable node 3080)

Never install into `~/.dsh`. Use the workspace stable node:

```powershell
$env:DSH_HOME='C:\Users\imeep\Documents\cursour\deepseek\.dsh'
pnpm --dir deepseek\deepseek-harness dsh plugin --profile web add C:\Users\imeep\Documents\cursour\plugins\game-demo-tool
```

The package's patch inserts the `game-demo-tool` loader row, so a host restart activates it. Build `dist/` first when installing from a source path (the version script below always rebuilds; a bare checkout can run `pnpm --dir plugins/game-demo-tool build`).

To replace an installed copy with a newly published version, remove then add (pnpm reports "Already up to date" otherwise):

```powershell
pnpm --dir deepseek\deepseek-harness dsh plugin --profile web remove @veren/game-demo-tool
pnpm --dir deepseek\deepseek-harness dsh plugin --profile web add C:\Users\imeep\Documents\cursour\plugins\game-demo-tool
```

## Publish a new version (author A)

```powershell
node scripts/game/demo-tool-version.mjs 0.2.0   # rewrites BEHAVIOR_VERSION + package.json, then builds
node scripts/game/demo-tool-version.mjs 0.1.0   # revert to the first version
```

The script rewrites exactly one behavior constant, aligns the manifest version, verifies both writes, and runs the package build. It strips credential/session environment variables before spawning the build.

## Verify the plugin really registers

1. After the restart, the host plugin page shows the `game-demo-tool` row enabled.
2. Open a session and ask the model to call `demo_assemble` with `{"topic":"market"}`; the result is `v1:market` on 0.1.0 and `v2:market` on 0.2.0.
3. Without a host, the same evidence runs offline: `pnpm --dir plugins/game-demo-tool test` mounts the real tool registry on a real Cordis context, asserts the registered name/schema, the versioned answer, the capability metadata and the activation log, then disposes the plugin and asserts the registration is gone.

## How the acceptance uses it

| # | Step with this package |
| --- | --- |
| 1 | Author A installs this package with the command above; the installed module (`@veren/game-demo-tool`, version 0.1.0) is the fact the economy observes to auto-create the product draft. A claims authorship with the package name and an operator verifies the claim. |
| 5 | B gets a trial/license and a Run; the Run's assembly step loads this installed package into the agent scope, enumerates the tool registry and finds `demo_assemble`, then a call returns `v1:<topic>` — real assembly, not a recorded id. |
| 7 | A fixes feedback and publishes 0.2.0 with `node scripts/game/demo-tool-version.mjs 0.2.0`, rebuilds the package, reinstalls it on the node; existing purchases/orders stay untouched (the order snapshot still names 0.1.0). |
| 8 | B upgrades the license to 0.2.0; the next Run assembles the newly installed version, and the same tool call now answers `v2:<topic>` while `run.pluginScope` records version 0.2.0. |

## Development

```powershell
pnpm --dir plugins/game-demo-tool typecheck
pnpm --dir plugins/game-demo-tool test
pnpm --dir plugins/game-demo-tool build
pnpm --dir plugins/game-demo-tool pack --dry-run --json
```

This package is a demonstration author product, not a production tool library: it needs no credentials, writes nothing outside its answer and is safe to grant to a trial user.
