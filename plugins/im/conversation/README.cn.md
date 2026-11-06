# @veren/im-conversation

重设计后的 im 家族的会话域：持久的房间、成员、消息、房间独占序号与只进不退的已读游标
——团队「发生过什么」的唯一事实来源。

## 何时使用

当 im 家族需要一个所有后续阶段都要读的事实存储时使用本包：渠道观察在这里变成持久的
房间消息，协调闸门在这里（房间写链内）判定，面板经 `imConv` 远端命名空间读取房间与
时间线。不要在这里加唤醒策略、仲裁或会话逻辑——它们在 `@veren/im-coordination` 与
`@veren/im-turn`。

## 它拥有什么

- `im_conversation` 存储域：rooms、room members、messages、按房间计数器、已读游标与
  clientId 幂等索引。
- `ConversationService`（`imConversation` 令牌）：post（按 client id 幂等、可带闸门）、
  list、lastPeerMessage、markRead、unread、房间与成员读取、addMembers（群聊追加成员；
  私聊拒绝，因为它的两个座位就是房间本身），以及 setWorkspace（房间的 DSH 工作区绑定）。
- 渠道吸收：确定性的 `chan:<provider>:<account>:<conversation>` 房间号、发送者入座、
  provider 重投即幂等回放。
- `imConv` 远端命名空间：rooms（同时列出宿主的工作区与部署默认）、roomMembers、messages、
  post、createRoom、setRoomWorkspace、addMembers、markRead。

## 房间工作区绑定

房间可以按规范路径指名它智能体回合运行的 DSH 工作区；`undefined` 表示部署默认工作区——
启动时由 `workspaceRegistry.initializeDefault` 解析出的那一个。调用方不指名时 `createRoom`
绑定该默认工作区；`setRoomWorkspace` 把群聊房间切换到注册表列出的某个路径（未知路径是
`INVALID_ARGUMENT`）。只有群聊能切换：私聊的两个座位就是房间本身。清除绑定就是一次不带
`workspacePath` 的服务调用；同值切换不写任何东西。绑定在这里是房间的事实；回合如何把它映射
成会话是 `@veren/im-turn` 的故事。

## 事件

- 每次新提交后发 `im/message-new`（回放保持沉默）。
- 房间投影变化时发 `im/room-updated`。
- 消费来自 `@veren/im` 的 `im/message-observed`。

## 配置

- `channelAgentPreset` —— 其智能体应答渠道房间的 preset；缺省时由合成的
  `agent:default` 以部署人格应答。
