# @veren/forum-bundle

The one-step install: the host service, the application pages and the Web page, composed in dependency order.

## When To Use It

Install this package when a DSH profile should get the whole forum stack at once. It is a **configuration-only** bundle — zero runtime code — whose patch inserts five loader rows:

| Row | Package | What it is |
| --- | --- | --- |
| `veren-orm-sqlite` | `@veren/orm/driver/sqlite` | Registers the `sqlite` dialect; the ORM core registers no dialect on its own |
| `veren-orm` | `@veren/orm/cordis` | The `ctx.verenOrm` service — the one database connection the forum opens, shared with `@veren/auth-core`. It **throws from `apply()` without a `dataSource`**, so the row ships with one |
| `forum` | `@veren/forum` | The root host service: owns the sixteen domain packages, opens the database, serves the HTTP surface and the Remote namespace |
| `forum-app` | `@veren/forum-app` | The design's pages, registered into the application framework |
| `forum-ui` | `@veren/forum-ui` | The sidebar entry and the site page in the Web GUI |

Skip it when you want only the host service, or prefer composing these rows in your own patch.

## Why The Rows Are Ordered That Way

The order is dependency order, not preference:
- `forum-app` hard-injects `apps` and `forum`, so it activates only after the framework layer *and* the host service are present.
- `forum-ui` reads the Remote namespace the host mounts and renders in the host's slot, locale and theme system.

## The Framework Rows Are Not Here

`app-registry` / `page-registry` / `task-center` / `app-host` are owned exclusively by `@veren/app-host-bundle`, which this bundle declares as a dependency. The dsh plugin reconciliation turns every installed dependency that declares `dsh.bundle.patch` into its own profile layer, so installing this bundle pulls the framework in and `app-host` is inserted exactly once no matter how many application bundles coexist. Re-inserting them here would double-insert the moment someone installs two application bundles.

## What The Bundle Test Pins

The most expensive mistake this stack can make is installing silently as a plain dependency: without `dsh.bundle.patch` the Loader never mounts the rows, and the install reports success while the forum simply does not exist. The test therefore asserts the declaration, the three rows, their order, their names, that every row stays enabled, that no framework row appears here, and that the dependency list names exactly the framework bundle plus the three members.

## Development

```bash
pnpm --filter @veren/forum-bundle test
```

The bundle has no build step and no runtime code.
