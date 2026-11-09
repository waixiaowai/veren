# @veren/agent-person

The durable **person** layer for agent sessions. A profession (an agent preset)
says what an agent can do; a person says who it is — name, nickname,
profile-only age, URL avatar, and story. Data ownership follows the person,
capability follows the profession, and a session pins the pair it started with.

Use when sessions must run as a named individual on top of a profession preset,
when several people share one profession and must not share notebooks, cursors
or attribution, or when an identity must survive model and engine changes. Skip
it when anonymous deployment-persona sessions are enough.

## What it does

- Stores persons and their profession sets in the `agent_person` storage domain,
  and one binding per session in the `agent_person_binding` domain.
- Subscribes to the awaited `agent/created` serial event, so every agent is
  bound to one person **before its first turn** — by framework guarantee, not
  by timing luck.
- Injects the identity into the rendered system prompt: the `person_name` /
  `person_nickname` / `person_story` prompt variables (registered
  unconditionally, because interpolation is strict) and a `person:identity`
  section appended after the deployment persona when a story exists.
- Never writes session events and never touches `SessionHeader`, so a stock
  reader always accepts the logs this plugin takes part in.

## The ownership entry (since 0.2.0)

Plugins that key durable data by owner do not read session bindings themselves:
they call `ownerOf(sessionId)` — the one ownership entry of the whole
repository. It returns the canonical `person:<personId>` owner ref of the
session's bound person, and it **refuses** an unbound session with
`AGENT_PERSON_UNBOUND` instead of returning null. Ownership has no anonymous
form, so there is no default to fall back to — most of all not the profession
preset.

The contract is exported once and shared, never retyped by a consumer:

- `AGENT_PERSON_SERVICE` — the service key consumers resolve the facade by.
- `PERSON_OWNER_PREFIX` (`person:`) — the only writable owner namespace.
- `personOwnerRef(personId)` — composes the canonical `person:<id>` ref.
- `AGENT_PERSON_UNBOUND` — the stable refusal code of `ownerOf`.

`@veren/notebook` is the first consumer: its tools resolve the caller's owner
through `ownerOf` and refuse with `notebook/no_person` when the service is
absent or the session is unbound. A deployment that keys data by owner but does
not compose this plugin is not a valid configuration.

## Config

| Key | Default | Meaning |
| --- | --- | --- |
| `autoBind` | `true` | Bind sessions without an explicit person by policy. |
| `defaultPerson` | `''` | Fallback person id when no profession matches. |
| `injectStory` | `true` | Whether the story enters the prompt. |
| `injectAge` | `false` | Age never enters the prompt; it is profile-only. |
| `avatarMaxChars` | `2048` | Avatar URL length cap (http/https only). |
| `storyMaxChars` | `4000` | Story length cap. |

## Facade

```ts
import { AgentPersonToken } from '@veren/agent-person';

const persons = ctx.get(AgentPersonToken);
const ada = await persons.create({ name: 'Ada', professions: ['standard'], story: 'Pioneered compilers.' });
await persons.bind('session-1', ada.id);          // explicit, before the first turn
const who = await persons.personOf('session-1');  // the bound person view, or null
const owner = await persons.ownerOf('session-1'); // 'person:<id>' — the ownership entry
```

`personOf` answers "who is bound here, if anyone" (null when unbound);
`ownerOf` answers "whose data is this session allowed to write" and refuses when
there is no person. Errors are structured: `AGENT_PERSON_NOT_FOUND`,
`AGENT_PERSON_INVALID`, `AGENT_PERSON_DEPARTED`,
`AGENT_PERSON_PROFESSION_UNKNOWN`, `AGENT_PERSON_ALREADY_STARTED`,
`AGENT_PERSON_UNBOUND`.

## Install

Install the bundle, not the member plugin:

```sh
dsh plugin --profile web add <path>/plugins/agent-person-bundle
```

The bundle inserts the host plugin and its management page with the default
policy; a profile may override the `agent-person` row by id (an override
replaces the whole config).

## Known limitations and deferred work

- The person management page ships as `@veren/agent-person-ui` (inside the
  bundle); the in-session person picker is still deferred.
- The core conversation hero exposes a `single` preset slot, so in-session
  person switching needs a core slot change and is out of scope.
- Legacy sessions created before this plugin have no binding and keep running
  under the deployment persona; `personOf` returns `null` for them and
  `ownerOf` refuses with `AGENT_PERSON_UNBOUND` — the reason data-keying
  consumers must treat "no person" as a first-class state.
