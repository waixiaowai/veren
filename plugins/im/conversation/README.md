# @veren/im-conversation

The conversation domain of the redesigned im family: durable rooms, members,
messages, room-exclusive sequences, and monotonic read cursors — the team's
single source of "what happened".

## When to use it

Use this package when the im family needs the fact store every other stage
reads: channel observations become durable room messages here, coordination
gates are judged here (inside the room write chain), and the panel reads rooms
and timelines from its `imConv` remote namespace. Do not add wake policy,
arbitration, or session logic here — those live in `@veren/im-coordination`
and `@veren/im-turn`.

## What it owns

- The `im_conversation` storage domain: rooms, room members, messages, per-room
  counters, read cursors, and the clientId idempotency index.
- `ConversationService` (`imConversation` token): post (idempotent by client
  id, gated), list, lastPeerMessage, markRead, unread, room/membership reads,
  addMembers (group seating; a direct room refuses because its two seats
  are the room), and setWorkspace (the room's DSH-workspace binding).
- The channel ingest: deterministic `chan:<provider>:<account>:<conversation>`
  room ids, sender seating, and provider redelivery as idempotent replay.
- The `imConv` remote namespace: rooms (which also lists the host's workspaces
  and the deployment default), roomMembers, messages, post, createRoom,
  setRoomWorkspace, addMembers, markRead.

## Room workspace binding

A room may name the DSH workspace its agent turns run in by canonical path;
`undefined` means the deployment default workspace — the one
`workspaceRegistry.initializeDefault` resolves at boot. `createRoom` binds the
default when the caller names nothing, and `setRoomWorkspace` switches a group
room to a path the registry lists (an unknown path is `INVALID_ARGUMENT`). Only
group rooms switch: a direct room's two seats are the room. Clearing the
binding is a service call without `workspacePath`, and a same-value switch
writes nothing. The binding is a room fact here; how a turn maps it to a
session is `@veren/im-turn`'s story.

## Events

- Emits `im/message-new` after every fresh commit (replays stay silent).
- Emits `im/room-updated` when a room's projection changes.
- Consumes `im/message-observed` from `@veren/im`.

## Configuration

- `channelAgentPreset` — the preset whose agent answers channel rooms; absent,
  the synthesized `agent:default` answers with the deployment persona.
