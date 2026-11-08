# @veren/game-ui

Use when a Web user must see and act on the playable agent game **inside the DSH shell**: this client plugin adds a Game main panel and a sidebar entry that read the same `/game/character/api` and `/game/api` routes the game services mount. The panel acts as the host session the browser was rendered for — `GET /game/character/api/session` says who the player is and whether they already have a character — and every private read and write carries `x-game-session`. It covers the character (create, rest, attributes, licensed skills, delivered works and cancellable projects), quests (take and dispatch one durable run, cancel a taken quest, stop the work this panel started), the plugin store (public offer catalogue, exact-version purchase, restricted trials, upgrades, my licenses, feedback that is private unless explicitly published), the author workbench (my plugins and versions, sales and trials, the pending feedback queue, test cases, publishing a new version with its issues / changes / test evidence / compatibility impact / cost change / upgrade advice, publishing a draft and delisting) and studios with contracts, plus real run metrics and the derived execution plan. Skip it when the game is driven by tools only.

## What it registers

- `main` slot shell, key `game`, namespace `game`; it declares and renders its own `game.panel` child slot with `session-maybe` scope, so the root panel still renders before any Session is selected.
- `game.panel` occupant: the session-bound body. It receives the framework's standard `sessionId` prop and shows "open a conversation first" with no write surface when it is absent.
- `sidebar.panellist` entry, order 25, same id, icon and localized label.

The player never types an identity or an internal id: the acting person comes from the host session binding, contract parties are chosen from the host person directory (`GET /persons`, departed people excluded), and request ids are minted with `crypto.randomUUID()`. Plugin-economy facts go through one gateway seam (`plugin-gateway.ts`): Phase A serves a structured stub (`plugin-source.ts`), and the HTTP adapter (`plugin-api.ts`) maps the frozen `/plugins`, `/orders`, `/licenses`, `/feedback`, `/testcases` and `/author/workbench` routes once the server mounts them.

## Notes on the plugin economy

- Names, versions, statuses, prices and error codes are rendered verbatim; only visible copy is localized (zh + en).
- A draft never appears in the public catalogue; a delisted offer stays readable for existing licenses but cannot be bought.
- Feedback is private unless the reporter ticks "make this feedback public"; the author's Resolve entry stays disabled until a passing test case proves the fix — there is no "mark fixed" button.
- There is no equipment, material, crafting, inventory-capacity or player-market surface: those are replaced by plugin licenses.

## Development

```bash
pnpm --filter @veren/game-ui build      # dist/index.js + lib/client.js
pnpm --filter @veren/game-ui typecheck
pnpm --filter @veren/game-ui test       # jsdom behavior tests for the panel
```
