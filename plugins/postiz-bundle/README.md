# @veren/postiz-bundle

Configuration-only profile layer that installs the whole content scheduling and
publishing stack of this repository in one step.

## When to use it

Use it when a DSH profile should carry the content scheduling and publishing
workbench: it inserts the `@veren/postiz` row (the durable publishing store, the
channel adapters, the authoring / scheduling / delivery chain, the delivery
queue, the HTTP gateway and the `/apps/postiz` calendar and detail pages) and the
`@veren/postiz-ui` row (the browser panel: the "内容排期" sidebar entry and its
calendar page).

Skip it when you compose those loader rows yourself, or when you want only the
headless store without the application or the panel.

## What it does

- Inserts exactly two loader rows, in dependency order:
  `{ id: postiz, name: '@veren/postiz' }` and
  `{ id: postiz-ui, name: '@veren/postiz-ui' }` — the panel reads and writes the
  gateway the Host row mounts, so it must come second.
- Declares `@veren/app-host-bundle` as a dependency, so the application framework
  rows (app registry, page registry, task center, app-host) are inserted by that
  single bundle — installing several application bundles never double-inserts
  them.
- Carries zero runtime code: the member plugins travel as plain dependencies.

## Install from the market (published)

This bundle is published to `https://npm.veren.top/` and listed in the market index
(`@veren/postiz-bundle`, category automation, label official). Install it from the
DSH "Discover" page by searching for "Content Schedule", or from the CLI:

```bash
# DSH_HOME must be the target environment's own home; the example is the stable test node
$env:DSH_HOME='deepseek\.dsh'
pnpm --dir deepseek/deepseek-harness dsh plugin --profile web add @veren/postiz-bundle
```

The member packages `@veren/postiz`, `@veren/postiz-ui` and the runtime dependency
`@veren/effects` are published to the same registry, so this install needs neither a
tarball nor a `file:` rewrite.

## Local tarball installation

`node scripts/pack.mjs` packs every member — plus the unpublished
`@veren/effects`, which the app depends on and the registry does not carry yet —
and rewrites the bundle's member dependencies to those sibling tarballs (the one
sanctioned `file:` rewrite for a local install).

`node scripts/verify-gateway.mjs [baseUrl]` then walks "connect a channel →
submit → publish → read back" against a running node and asserts each step.

## Commands

```bash
pnpm --dir plugins/postiz-bundle test
node plugins/postiz-bundle/scripts/pack.mjs
node plugins/postiz-bundle/scripts/verify-gateway.mjs http://127.0.0.1:3080
pnpm --dir deepseek/deepseek-harness dsh plugin --profile web add plugins/postiz-bundle
```
