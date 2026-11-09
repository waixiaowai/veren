# @veren/notebook-bundle

Configuration-only bundle that composes the complete private-notebook stack in
one profile layer: the durable Host service and its `notebook__*` tools, the
application layer that surfaces the box under `/apps/notebook`, the Web page a
person uses, and — as dependencies — the identity layer and the application
framework the stack needs.

## When to use it

Use this package when a DSH profile should get the whole stack installed and
composed as one unit: durable card boxes owned by agent persons, the
model-facing tools (including the box's talking-back face, `list_backlinks` and
`list_hubs`), the `/apps/notebook` pages, and the Web panel. Skip it if you want
only the Host service (install `@veren/notebook` alone), or if you compose these
plugins row by row in your own patch.

## What it inserts

```yaml
- insert:
    - id: notebook
      name: '@veren/notebook'
    - id: notebook-app
      name: '@veren/notebook-app'
    - id: notebook-ui
      name: '@veren/notebook-ui'
```

Order matters: the Host owns the storage domain, the `notebook` Remote namespace,
and the tools; the application layer hard-injects `apps` and the `notebook`
service; the page talks to that namespace.

## Companion bundles it depends on (and deliberately does not duplicate)

The committed manifest declares two companion bundles as dependencies, and the
patch inserts **neither** of their rows — each companion owns its own loader
rows, so they are inserted exactly once no matter how many bundles coexist (G1
dedup contract):

- **`@veren/app-host-bundle`** — owns every application-framework row
  (`app-registry`, `page-registry`, `task-center`, `app-host`). Installing the
  notebook bundle therefore pulls the framework in, and `app-host` is never
  double-inserted.
- **`@veren/agent-person-bundle`** — owns the identity layer's row
  (`agent-person`, plus its management page). A notebook is owned by an agent
  person, and every notebook tool resolves its caller's owner through the
  agent-person service; a profile that installed the notebook stack without the
  identity layer would leave the tools permanently refusing with
  `notebook/no_person`. Declaring the dependency is what keeps ownership
  resolvable; re-inserting the `agent-person` row here would break the same G1
  dedup contract.

## Application layer

The application layer is its own member package, `@veren/notebook-app` (G2
package split): the `notebook` app (pages under `/apps/notebook/...` plus
`notebook__*` page tools) riding the Host service's public tools port. It is a
separate loader row, so a profile can install the Host alone (tools only) or
the whole stack — the boundary is visible in the plugin page either way.

## Ownership

Every box belongs to an agent person: the Host resolves `person:<personId>`
through the agent-person service on each tool call, and there is no preset
fallback. Legacy profession boxes written before this contract stay readable and
read-only, and are claimed to a person through the Host's `claimOwner`. This
bundle's job is to make that stack installable in one step — it adds no
ownership logic of its own.

### Breaking change in 4.0.0-rc.4 (with @veren/agent-person 0.2.0)

Ownership changed from "preset first, person fallback" to "the person only, with
no fallback". The bundle's only change for this release is its dependency
graph: it now declares `@veren/agent-person-bundle`, because the notebook tools
resolve their caller through the agent-person service and a profile without that
layer would refuse every notebook call with `notebook/no_person`. Existing
`preset:` / bare-preset-id rows stay readable and read-only
(`notebook/legacy-owner-read-only`), a title collision refuses a claim whole
(`notebook/claim-target-conflict`), and the storage domain stays version 1 with
zero migration.

## Installation

Install the bundle package into the target profile (for example
`dsh plugin --profile web add <path>/plugins/notebook-bundle`). The committed
manifest keeps `workspace:^` ranges for the member and companion bundles, which
is what a published bundle needs. When a profile cannot resolve those ranges
locally, `scripts/pack-local.mjs` produces a throwaway bundle tarball whose
dependency entries point at the member tarballs; the committed manifest is never
modified.

## Development

```sh
pnpm --dir plugins/notebook-bundle test
```
