# @veren/agent-person-bundle

The profile bundle for the agent-person capability: one patch row that inserts
the `@veren/agent-person` host plugin with the default policy.

Use when a profile wants persons, session bindings, and identity prompt
injection installed as one row. Skip it when the host plugin is composed by
other means.

## What it does

- Inserts the `agent-person` row: `autoBind: true`, `injectStory: true`,
  `injectAge: false` (age never enters the prompt — the bundle pins this),
  `avatarMaxChars: 2048`, `storyMaxChars: 4000`.
- A profile may override the row by id; an override replaces the whole config,
  so every key must be restated.

## Install

```sh
dsh plugin --profile web add <path>/plugins/agent-person-bundle
```
