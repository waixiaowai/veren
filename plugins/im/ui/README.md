# @veren/im-ui

The human face of the collaboration workspace: a sidebar panel where a person
opens conversations, writes into a room and watches the agent answer, authorizes
WeChat by scanning the QR right in the page, browses accounts and the people
directory, and reads the stranger-intake audit.

协作工作区的人机界面：一个侧栏面板——人在这里新建会话、往房间里写字并看着智能体回复、
二维码就在页面里扫码授权微信、账号与人员目录一眼看全、陌生人采集审计随手可查。

## When to use / 什么时候使用

Install alongside `@veren/im-bundle` whenever a person (not just an agent)
should manage IM from the Web GUI. Skip it for headless, ACP, or SDK profiles,
where the `im_*` tools already cover every operation.

只要有人（而不仅是 agent）需要在 Web 界面管理 IM，就随 `@veren/im-bundle` 一起安装。
headless、ACP、SDK profile 跳过——`im_*` 工具已覆盖全部操作。

## What the panel shows / 面板内容

| Tab / 页签 | Content / 内容 |
|---|---|
| 会话 Conversations | every room's timeline; 「新建会话」seats the owner and the default agent, the composer writes as `human:owner`, and the five-second poll refreshes the list *and* the open timeline so an agent's reply lands without a manual refresh. A group's info rail invites more people and agents at any time (`addMembers`); a direct room offers no invite entry because its two seats are the room. A group room's header also carries the workspace chip: it lists the deployment's DSH workspaces, checks the room's current one (the room's own binding, else the deployment default) and binds the room with `setRoomWorkspace`; a direct room renders the same fact as a read-only line, because a private conversation is not where the binding is rewired. While a turn runs, a non-interactive working row under the last message shows the agent's phase (thinking / running a tool / writing the reply), the elapsed time, and the tail of the streamed reasoning; it disappears the moment the reply lands. Unread counts ride the same poll and clear when a room is opened; `@` opens a keyboard-reachable member picker; each message offers a hover copy action; newer messages follow the reader only while they are at the bottom, otherwise a jump-to-latest bar appears under the timeline (a reserved strip, so it never covers the last message) / 全部房间的时间线；「新建会话」给所有者与默认智能体安排座位，输入区以 `human:owner` 写入，五秒轮询同时刷新列表与打开中的时间线，智能体的回复无需手动刷新即可出现。群聊的信息侧栏可以随时邀请人和智能体（`addMembers`）；私聊没有邀请入口，因为两个座位就是房间本身。群聊页头还带一枚工作区标签：列出部署的 DSH 工作区、勾选房间当前所属（自身绑定，否则部署默认），并通过 `setRoomWorkspace` 完成绑定；私聊把同一事实渲染成只读一行——私聊不是重新指定绑定关系的地方。回合运行期间，最后一条消息之下有一条不可交互的工作行，显示智能体的阶段（思考 / 调用工具 / 撰写回复）、已用时间与流式推理的末尾；回复落地即消失。未读数随同一次轮询到达、打开房间即清空；输入 `@` 打开键盘可达的成员选择器；每条消息有悬停复制；新消息只在读者位于底部时跟随，否则给出「回到最新」胶囊 |
| 智能体 Agents | the roster read from the deployment's DSH presets (an agent is a preset): a display heading with the count, summary chips (agents / conversations / unread), and one card per agent with its preset id, room count, last activity and a chat action that opens or starts a direct conversation / 从部署的 DSH preset 读出的名册（智能体就是 preset）：带计数的大标题、摘要芯片（智能体/会话/未读），每个智能体一张卡片，显示 preset id、会话数、最近活动与「聊天」动作（打开或新建私聊） |
| 账号 Accounts | authorized accounts with online/offline badges, the QR bind wizard (start, poll, verify code), and unbind / 已授权账号与在线徽标、二维码绑定向导（发起、轮询、验证码）与解绑 |
| 人员 People | the address book: search across names, aliases, contacts, and notes; create a manual contact, edit every profile field (name, real name, aliases, contacts, bio, notes), and delete one with confirmation. A manual contact has no reachable address until a channel observes it and is marked "profile only" / 通讯录：按名字、别名、联系方式与备注搜索；手工新增联系人，编辑全部档案字段（名字、真名、别名、联系方式、简介、备注），删除前二次确认。手工联系人被渠道观察到之前没有可达地址，会被标注「仅档案」 |
| 设置 Settings | the two 2.x surfaces kept out of the everyday path: stranger-intake audit and the CMS cloud directory / 从日常路径里退出的两个 2.x 面：陌生人采集审计与 CMS 云端目录 |

The sidebar row carries the viewer's unread total as a badge — `99+` past two digits — and draws nothing while every room is read. The same five-second rooms poll feeds it, so the count stays live with the page closed; a shell without the `sidebar.panellist.badge` seat keeps the plain row.
侧栏入口在行尾显示查看者的未读合计角标（超过两位显示 `99+`），所有房间都已读时不画任何东西。角标与面板共用同一次五秒轮询，因此页面关闭时计数依然新鲜；未声明 `sidebar.panellist.badge` 座位的外壳保持原本的行样式。

## Layout / 布局

The page fills the panel box and never paints past it. The title, the refresh
action, and the tab bar stay pinned; the four document tabs scroll together in
one region below the bar, so a long settings page scrolls instead of running off
the window edge and its last control stays clickable. The conversations tab is
the exception: it owns the full height, laid out as one gutter system — 24px of
pane padding, then a single reading column capped at 920px that the room header,
the timeline and the composer all share, so their edges line up and wide windows
gain symmetric whitespace instead of kilometre-wide message lines. The timeline
keeps a 20px message rhythm and reserves its scrollbar lane, so a bubble never
hides behind the bar. The info rail defaults to 300px (240–360 draggable, 20/24px
padding) and folds itself away below a 1180px workspace so the chat stays
readable; the fold handles ride the seams they belong to — 24×24, centred on the
divider, hover/focus only, never on top of a title.

页面恰好占满面板盒子，绝不画到盒子之外。标题、刷新动作与页签条固定不动；四个文档页签在
页签条之下的同一个区域里滚动，长设置页因此是滚动而不是溢出窗口边缘被裁掉，最后一个控件
始终可点。会话页签是例外：它占满整高，并采用一套沟槽体系——窗格两侧 24px 内边距，里面一条
上限 920px 的阅读列，由房间页头、时间线与输入区共用，因此三者边缘对齐，宽窗口得到对称留白，
而不是上千米宽的消息行。时间线保持 20px 的消息间距并预留滚动条通道，气泡因此不会藏在滚动条
后面。信息侧栏默认 300px（可在 240–360 之间拖动，内边距 20/24px），工作区窄于 1180px 时
自动收起让聊天区保持可读；折叠把手长在它所属的接缝上——24×24、居中于分隔条、仅悬停/聚焦
出现，绝不压住标题。

## Write paths / 写入路径

The panel is the only surface that writes as the human. `imConv` exposes
`post`, `createRoom`, `addMembers` and `setRoomWorkspace` next to the read
methods; all four go through the conversation service, which announces
`im/message-new` after a fresh commit. That event is what wakes the agent —
channel ingest, the model's `im_send`, and the composer all feed the same
fan-out. Binding a room to a DSH workspace decides where that room's agent turns
run; a room without a binding keeps using the deployment default.

面板是唯一以「人」的身份写入的表面。`imConv` 在读取方法旁暴露 `post`、`createRoom`、
`addMembers` 与 `setRoomWorkspace`；四者都走会话服务，由它在提交后发出 `im/message-new`。
这个事件正是唤醒智能体的输入——渠道吸收、模型的 `im_send` 与输入区都汇入同一个扇出。
把房间绑定到某个 DSH 工作区，决定的是这个房间的智能体回合在哪里运行；没有绑定的房间继续
使用部署默认。

## Architecture / 架构

Browser-only plugin (the Node half is an empty Loader row). The browser half
mounts three Remote namespaces by hand — `im` (the core: accounts, people,
intake, QR bind), `imConv` (the conversation domain: rooms with their workspace
registry, members, messages, post, createRoom, addMembers, setRoomWorkspace,
markRead, unreadCounts), and `imTurn` (the turn domain's live activity:
`activity`) — and renders observables polled every five seconds; the
bind wizard polls every two seconds while open, and the activity loop runs at
1.2s while a turn is live and 3s while nothing runs. Styles define the Cumora
palette once (sky / coral / gold / whisper / ink / paper / cloud, with a dark
override) and every rule reads a token; copy is typed zh/en with compile-error
parity.

纯浏览器插件（Node 半边是空 Loader 行）。浏览器半边手工挂载三个远端命名空间——`im`
（核心：账号、人员、采集、扫码绑定）、`imConv`（会话域：房间及其工作区注册表、成员、消息、
写入、建房、加成员、切换工作区、已读、未读计数）与 `imTurn`（回合域的实时活动：`activity`）
——渲染每五秒轮询的可观察对象；绑定向导打开期间每两秒轮询，活动循环在有回合运行时 1.2 秒、
没有时 3 秒。样式在令牌块里定义一次 Cumora 调色板（sky / coral / gold / whisper / ink /
paper / cloud，含暗色覆盖），所有规则只读令牌；文案 zh/en 双语带编译期 parity。
