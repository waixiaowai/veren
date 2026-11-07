# @veren/game-ui

Use when a Web user must see and act on the playable agent game **inside the DSH shell**: this client plugin adds a Game main panel and a sidebar entry that read the same `/game/character/api` and `/game/api` routes the game services mount. The panel covers quests (take and dispatch a real run), the player market (buy) and real run metrics, and it sends the `x-game-token` on every write. Skip it when the game is driven by the standalone `/game/character/api/ui` page or by tools only.

## What it registers

- `main` slot panel, key `game`, namespace `game`.
- `sidebar.panellist` entry, order 25, same id, icon and localized label.

## Development

```bash
pnpm --filter @veren/game-ui build      # dist/index.js + lib/client.js
pnpm --filter @veren/game-ui typecheck
pnpm --filter @veren/game-ui test
```

The write token is remembered in `localStorage` under `game.token` and starts empty: paste the operator token your deployment configured, or leave it empty and let the DSH shell's own authenticated browser session authorize the write.
