# @veren/postiz-bundle

Configuration-only profile layer that installs the whole content scheduling and
publishing stack of this repository in one step.

## When to use it

Use it when a DSH profile should carry the content scheduling and publishing
workbench: it inserts the single `@veren/postiz` row, which brings the durable
publishing store, the channel adapters, the authoring / scheduling / delivery
chain, the delivery queue and the `/apps/postiz` calendar and detail pages.

Skip it when you compose those loader rows yourself, or when you want only the
headless store without the application layer.

## What it does

- Inserts exactly one loader row: `{ id: postiz, name: '@veren/postiz' }`.
- Declares `@veren/app-host-bundle` as a dependency, so the application framework
  rows (app registry, page registry, task center, app-host) are inserted by that
  single bundle — installing several application bundles never double-inserts
  them.
- Carries zero runtime code: the member plugin travels as a plain dependency.

## Commands

```bash
pnpm --dir plugins/postiz-bundle test
pnpm --dir deepseek/deepseek-harness dsh plugin --profile web add plugins/postiz-bundle
```
