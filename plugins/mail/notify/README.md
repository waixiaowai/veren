# @veren/mail-notify

Automatic notice on task completion. One event fires the seeded
`station-notice` workflow on its own:

- **Task completed** — `task-center/completed`, broadcast after a task's `done`
  state commits. The notice names the task, carries the completion summary and
  the artifact references. It goes to the recipients named in `recipients` (the
  seeded station owner, `host`, by default) over the workflow in `workflow`.

## What this plugin deliberately does not do

It does not send session-end notices. Two designs were tried and both were
wrong:

- On `session/disposed`, process exit cut the delivery mid-flight and left a
  chain with a run and no job, pending forever — it looked sent and was not.
- On `session/flush` it did deliver, but flush fires at every durability
  checkpoint, so every session and every child session produced "some session
  ended". State, no content, noise within a day.

What a closing session owes a reader is *what got done, how it went, what is
left*. An event cannot know that; only the model can. So the closing report
belongs to the `mail-notifications` skill, which tells the model to call
`mail_send` once at the end of a session with a substantive report.

## Delivery discipline

- A missing mail service is not an error: the plugin loads and stays silent.
- A missing recipient list sends nothing.
- A failed trigger logs one line and returns; a notice never turns its
  triggering fact into a failure.
- Every notice carries a deterministic `transactionId`
  (`mail-notify:task:<id>`), so a repeated delivery is refused by the mail
  service instead of arriving twice.

*Accepted is not delivered.* `trigger` returning `PROCESSED` means the chain
was created. Read the mail activity view for what actually went out.

## Configuration

| Field | Default | Meaning |
| --- | --- | --- |
| `notifyOnTaskComplete` | `true` | send a notice when a task reaches `done` |
| `workflow` | `station-notice` | the workflow trigger identifier to fire |
| `recipients` | `['host']` | recipient identifiers to notify |

See `README.cn.md` for the Chinese version.
