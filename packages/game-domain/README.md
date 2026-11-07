# @veren/game-domain

The playable game's **pure rules**. Every function is deterministic: no host, no
storage, no model, so the same inputs always produce the same integers and each
rule can be pinned by a test.

It follows [`docs/economy/game-economy.md`](../../docs/economy/game-economy.md):
attributes are public integers with fixed bounds, labour spends energy and rest
restores it, proficiency grows with diminishing returns, credit is a record of
delivery facts (never bought), equipment is counted by slot with durability,
recipes have explicit inputs/outputs, and work eligibility and outcomes are fixed
rules rather than model judgement.

## What it owns

| Unit | Responsibility |
| --- | --- |
| `attributes` | bounds, clamping, energy spend/rest, mood/credit deltas |
| `proficiency` | diminishing proficiency gain, skill gates and learning |
| `credit` | concrete credit facts, credit bands, offer floors |
| `equipment` | four slots, one item each, durability, efficiency, maintenance |
| `recipes` | deterministic inputs/outputs; failed crafts consume only listed materials |
| `work` | eligibility (energy, credit floor), fixed reward and proficiency outcome |

## Use this package

Depend on it from the host-facing packages (`@veren/game-kernel`,
`@veren/game-runner`, and the future character service) when you need the game
rules without a database connection.

```ts
import { canTakeWork, resolveWork, type WorkOffer, type CharacterState } from '@veren/game-domain'
```

## Boundary

This package does not persist characters, schedule work, call models or move VC.
Those belong to the kernel/runner and the later economy slice.
