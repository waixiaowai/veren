# @veren/economy-ui

A Veren Client plugin for the economy design: one main panel and one sidebar entry with tabs for the
overview, quests, market, production workspace, wallet and published parameters.

Use it when a human must see and act on the economy from the Web GUI — compare rewards and costs,
publish and claim work, buy a versioned license, watch a production order move through review, and
read VC and model-token limits side by side. Skip it when the economy is driven only by page sessions
or model tools; the Host service (`@veren/economy`) is what owns the rules either way.

## What it registers

- `main` (keyed `economy`): the `EconomyPanel`, with a tab strip for Home / Quests / Market / Craft /
  Wallet / Policy.
- `sidebar.panellist` (id `economy`, order 24): the entry that opens the panel.
- Locale namespace `economy`: English and Chinese dictionaries with identical keys.
- One injected `<style>` with the panel sheet; DSH `--dsw-*` tokens only, no literal colours.

## Data seam

The panel reads the same JSON API the Host service mounts, `/economy/api/*`:

| Screen | Routes |
| --- | --- |
| Home | `GET /overview` |
| Quests | `GET /quests`, `GET /quests/:id`, `POST /quests`, `POST /quests/:id/claim`, `/deliver`, `/settle`, `/cancel` |
| Market | `GET /market`, `GET /market/:id/quote`, `POST /orders`, `GET /inventory` |
| Craft | `GET /craft`, `POST /crafts`, `POST /crafts/:id/fund`, `/advance`, `/review` |
| Wallet | `GET /wallet`, `POST /allowances`, `GET /inventory` |
| Policy | `GET /policy`, `POST /policy` |

Every request carries the acting subject in identity headers. The header form is the trusted-local
deployment shape; a Host with a real session framework replaces the resolver (`ActorDirectory.replace`)
and the panel keeps working unchanged. The subject is a draft the panel remembers across reloads, not
an authorization decision — the Host decides what a request may do.

## States and access

- Loading renders a `progressbar` and keeps the layout height; failure renders a `role="alert"` with
  a retry; empty results render the message each screen owns; ready renders the data.
- Tabs are a real `tablist` (`role="tab"`, `aria-selected`, roving `tabIndex`) and respond to
  ArrowLeft/ArrowRight/Home/End.
- Switching the acting subject resets the screen, drops any in-flight response from the previous
  subject (sequence guard in `EconomySource`), and remounts the screen so drafts do not leak across
  subjects.
- With a subject selected, the panel's **Open quests as this person** button asks the deployment's
  page-session remote (`appHost/open`) to open `/apps/economy/quests/?personId=…&controllerId=…`, so
  the page session starts bound to that person and its model usage is attributed to them. When the
  deployment mounts no such remote the button answers with an honest "page sessions are unavailable"
  line instead of failing silently.
- The subject header also lists every identity that already holds an account (`GET
  /economy/api/identities`, ids only — never balances), so an operator can pick the identity to
  inspect instead of typing opaque ids. A missing identity answers `ECON_IDENTITY_REQUIRED` and the
  panel asks for both fields; a real cross-subject read still answers `ECON_FORBIDDEN`.
- The **All** tab is the founder view: one read-only screen over every account and balance, quest
  status counts, settlements, market scale, per-person model usage, supply/recycle totals and the
  audited-read count. It needs no acting subject, has no write controls, and every look appends an
  audit row (`economy_operator_reads`); the deployment can close it with `operatorView: false`.
- Every visible string comes from the locale dictionaries; both languages carry the same keys.
- Motion has one transition and collapses to a direct switch under `prefers-reduced-motion: reduce`.

## Development

```bash
pnpm install --filter @veren/economy-ui
pnpm --filter @veren/economy-ui typecheck
pnpm --filter @veren/economy-ui test
pnpm --filter @veren/economy-ui build   # dist/index.js (Node row) + lib/client.js (browser half)
```

The browser half is bundled into the module-loader envelope, so the Web application discovers it from
the active Loader row (the package declares `dsh.client`). `lib/client.js` and `dist/` are build
products and are not committed.

Tests: `tests/source.spec.ts` covers the loader, the stale-response rule and refusal codes;
`tests/panel.spec.tsx` covers the four states, keyboard tabs and subject submission via
Testing Library; `tests/styles.spec.ts` covers tokens, reduced motion and dictionary equality.

## Related

- `@veren/economy` — the Host service, ledger, HTTP surface and page-session tools.
- `docs/economy/` — the design: product pages, component contracts, acceptance criteria and evidence.
