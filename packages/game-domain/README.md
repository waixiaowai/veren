# @veren/game-domain

The playable game's **pure rules**. Every function is deterministic: no host, no
storage, no model, so the same inputs always produce the same integers and each
rule can be pinned by a test.

It follows [`docs/economy/game-economy.md`](../../docs/economy/game-economy.md)
and its implementation contract
[`docs/economy/plugin-economy.md`](../../docs/economy/plugin-economy.md):
attributes are public integers with fixed bounds, labour spends energy and rest
restores it, proficiency grows with diminishing returns, credit is a record of
delivery facts (never bought), work eligibility and outcomes are fixed rules
rather than model judgement, and the plugin-author economy decides what a run may
use — birth tools, licensed plugin tools, skills, trials and upgrades.

## What it owns

| Unit | Responsibility |
| --- | --- |
| `attributes` | bounds, clamping, energy spend/rest, mood/credit deltas |
| `proficiency` | diminishing proficiency gain and the public level |
| `credit` | concrete credit facts, credit bands, offer floors |
| `work` | eligibility (energy, credit floor), fixed reward and proficiency outcome |
| `types` | the public vocabulary: character state, attributes, learned skills, work offers |
| `hash` | stable fingerprints for plans and idempotency keys |

## Plugin-author economy

| Unit | Responsibility |
| --- | --- |
| `plugin-economy` | offer vocabulary (`ToolRef`, `SkillSpec`, `PermissionSpec`, `OfferVersionSpec`, `OfferPolicy`, `PluginOffer`, `LicenseGrant`, `TrialLimits`), `validateOffer`, `trialLimits`, and the birth-tool tables `baseTools` / `HOST_BASE_TOOLS` |
| `plugin-plan` | `planFor` → `ExecutionPlanV2`: birth tools ∪ licensed tools, profession steps ∪ skill steps, acceptance ∪ skill checks, summed budget bonus, `risk:<skillId>` and an order-independent fingerprint; also the profession baseline `PROFESSION_STEPS` / `baseSteps` and `TOKENS_PER_FOCUS` |
| `plugin-upgrade` | `upgradeOptions`: which newer version a licence holder may move to, why, and that a delisting never revokes a licence |
| `plugin-snapshot` | `PackageSnapshot` / `PackageFileFact`, `contentHashOf` and `snapshotMatches`: the immutable content identity a licensed run verifies before loading |
| `plugin-testcase` | `AssertionExpect` / `TestCaseAssertion` (`tool-result` / `file` / `host-fact`), `parseAssertions`, `assertionsAreMachineCheckable` and `evaluateExpect` |
| `plugin-studio` | `StudioLicenseGrant` / `StudioMembership` and `effectiveStudioGrants`: the active shared licences one member may use, with their provenance |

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
  skills.
- A snapshot hash covers `${path}\0${sha256}\n` in path order, so file order never
  matters and any content change changes the hash.
- `parseAssertions` is strict: an unknown kind, a missing field, an invalid regex
  or an empty expectation is rejected with the stable `invalid-assertions` prefix;
  a `file` assertion that checks nothing is not machine-checkable.
- Studio grants count only while the grant is active and the person is currently a
  member; they carry `sharedFrom` and never become personal licences.

```ts
import { planFor, validateOffer, type PlanInputV2 } from '@veren/game-domain'
```

## Use this package

Depend on it from the host-facing packages (`@veren/game-kernel`,
`@veren/game-runner` and `@veren/game-character`) when you need the game rules
without a database connection.

```ts
import { canTakeWork, resolveWork, planFor, type WorkOffer, type PlanInputV2 } from '@veren/game-domain'
```

## Boundary

This package does not persist characters, schedule work, call models or move VC.
Those belong to the kernel/runner and the character service.
