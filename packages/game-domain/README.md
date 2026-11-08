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
| `plan` | one run's steps, token budget and refusal list, derived from profession, skills and equipped assets |
| `skills` | the observable tier table: a level adds method steps, raises the budget and unlocks a content check |
| `plugins` | the equipment-to-plugin table: each capability names one distinct DSH tool package, its tools and version range |

## Plugin-author economy (additive)

The plugin-author economy's rules are additive to the older equipment slice and
live in two modules:

| Unit | Responsibility |
| --- | --- |
| `plugin-economy` | offer vocabulary (`ToolRef`, `SkillSpec`, `PermissionSpec`, `OfferVersionSpec`, `OfferPolicy`, `PluginOffer`, `LicenseGrant`, `TrialLimits`), `validateOffer`, `trialLimits`, `upgradeOptions`, and the birth-tool tables `baseTools` / `HOST_BASE_TOOLS` |
| `plugin-plan` | `planFor` → `ExecutionPlanV2`: birth tools ∪ licensed tools, profession steps ∪ skill steps, acceptance ∪ skill checks, summed budget bonus, `risk:<skillId>` and an order-independent fingerprint |

Semantics worth knowing:

- `baseTools(preset)` returns one preset's birth tools; an unknown preset falls
  back to the narrowest `standard` set, so it never gains extra ability.
- `validateOffer(offer, version, registeredTools?)` returns the reasons a version
  may not go public (missing author, unverified author, non-positive price,
  missing compatibility, a sold birth tool, an undeclared permission, an
  unregistered tool); only an empty list may be published.
- `trialLimits(policy, version)` returns the token/minute caps, the
  `trial-restricted` workspace and the whitelist `declared tools − TRIAL_DENIED_TOOLS`.
- `upgradeOptions(licenses, versions)` follows SemVer: a same-major move is free,
  a major bump needs a new purchase, and a delisting never revokes a licence.
- `SkillSpec.budgetBonusBp` is a bonus in basis points summed across effective
  skills — not the old absolute `SkillRule.budgetBp` tier.

```ts
import { planFor, validateOffer, type PlanInputV2 } from '@veren/game-domain'
```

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
