# @veren/forum-ui

论坛作为一个人所使用的样子：令牌、组件与页面，按设计的分层来分层。

## 什么时候用它

当论坛需要在 Web 图形界面里可用时安装本包——侧栏入口与站点页面。它是呈现层包：经客户端入口交给它的回调读取，从不直接访问
数据库。

无界面、ACP 或 SDK 场景跳过它：那里 `@veren/forum` 已经通过 HTTP 与 Remote 命名空间提供全部操作。

## 各层

| 文件 | 设计章节 | 内容 |
| --- | --- | --- |
| `tokens.ts` | ui.md §1、§2 | 亮暗两套颜色、七档间距、字号层级、三档动效、圆角、断点，以及发射它们的 `:root` 块 |
| `basic.tsx` | components/basic.md | `Button`、`Field`、`Spinner`、`Card`、`EmptyState`、`ToastStack`、`useToasts` |
| `display.tsx` | components/basic.md §2 | `Avatar`、`Chip`、`Tag`、`Stat`、`Skeleton`——让列表读起来像社区的标记 |
| `icons.tsx` | ui.md §7 | 线性图标族（回复、浏览、点赞、置顶、热议、成员、邮件等），内联 SVG |
| `toolbar.tsx` | components/composite.md | `FeedTabs`、`CategoryChips`——排序与板块筛选 |
| `api-actions.ts` | api.md §发布/互动/搜索 | `publishTopic`、`reactTopic`、`fetchLikedIds`、`searchTopics`——写入与动作的接缝 |
| `composite.tsx` | components/composite.md | `MainShell`、`TopicList`、`PageState`、`ConfirmDialog` |
| `topic-card.tsx` | components/composite.md | `TopicCard`——社区卡片，带着它的头与它的作者行 |
| `aside.tsx` | components/composite.md §2 | `HomeAside`、`WidgetCard`——首页侧栏（热议、成员、关于） |
| `business.tsx` | components/business.md | `ReplySection`（已采纳答案钉在列表之上）、`InboxSection`——站内信列表、未读数与全部已读 |
| `reply-tree.ts` | components/business.md §3.2 | 作为数据的这条楼：递归投影、评论计数、层级上限与请求体——纯函数，node 环境的测试可以直接调用 |
| `reply-thread.tsx` | components/business.md §3.2 | `ReplyTree`——递归的评论树，每一层都可折叠 |
| `reply-controls.tsx` | components/business.md §3.2 | 两个输入框，以及一条评论自己的那些按钮：回复、折叠、采纳 |
| `console.tsx` | components/business.md §3.3 | `ConsoleDataPage`——按资源、列与权限参数化的运营台表格 |
| `time.ts` | ui.md §6 | 列表的相对时间与悬停的绝对时间 |
| `api.ts` | components/pages.md | 站点自己的纯 JSON API：信封读取、流、板块与收件箱 |
| `api-topic.ts` | components/pages.md | 一条话题，以及它下面整条楼 |
| `feed-load.ts` | components/pages.md | 流的一次取页 |
| `feed-state.ts` | components/pages.md | 流的行、它的游标，以及收窄它的筛选 |
| `live.ts` | components/pages.md | 实时流的 hook 与它的动作：回复、全部已读、打开话题、打开收件箱 |
| `live-map.ts` | components/pages.md | API 行到组件形状的纯投影，以及失败文案 |
| `panel-types.ts` | components/pages.md | 面板的数据契约：一屏、hook 答的东西、注册注入的东西 |
| `pages.tsx` | components/pages.md | `FeedPage`、`TopicPage`、`InboxPage`、`ConsolePage`——薄封装，不发请求 |
| `page-feed.tsx` | components/pages.md | 流页的零件：页头、工具栏、列表与空态 |
| `page-topic.tsx` | components/pages.md | 话题页的零件：正文、标记与作者行 |
| `styles.ts` | ui.md §1.1、§9 | 样式表，令牌在前；`styles-shell/base/feed/marks/detail.ts` 承载各节，焦点环另有一层 |
| `locales.ts` | ui.md §6 | 类型化双语字典，因此漏译是编译错误 |

## 回复楼

一条评论可以被回答，那个回答又可以被回答。因此这棵树是递归的，而不是两层深：`reply-tree.ts` 持有投影与规则，
`reply-thread.tsx` 渲染各层，`reply-controls.tsx` 持有读者能对一条评论做的事。

- **每一条评论都能被回复。** 那个动作会在它下面打开一个输入框，提交
  `{ targetKind: 'comment', targetId: <那条评论的 id>, postId: <话题 id>, content }`。顶层输入区仍然提交给话题本身。层级由
  服务端从被指名的父评论推导，因此客户端从不自报深度。
- **论坛自己的上限说了算。** 客户端在第十层把回复动作置灰，并把理由写在屏上；服务端才是权威，读者看到的是它给出的拒绝理由。
- **深的楼读得下去。** 每往下一层就缩进 16px，左边有一条连接线；读者折起的分支仍在树里保有位置。
- **已采纳的答案仍旧被提到列表之上**，这一条不变。

## 它遵守的规范

- **没有字面颜色。** 用例断言组件规则引用 `var(--forum-*)`，且不含十六进制或 `oklch()` 值。
- **减少动态效果时全部动画坍缩为直接切换**，转圈也停止。
- **焦点环永不移除**——没有替代方案的 `outline: none` 是用例失败，而不是评审意见。焦点环单独成层，因此漏掉了环的控件在一处就能被发现。
- **空态说明这块区域是干什么的以及下一步做什么**，因为设计排除了只写「没有数据」。
- **已采纳的答案被提到列表之上**，因为让读的人自己滚下去找答案，等于没有回答。
- **被拒绝的回复保留读者写下的字**，因为一次失败的写入必须说出来。
- **每一层都是数据进、回调出。** 没有组件去取数；页面不拥有请求。
- **一个外框、一套留白、一个内容列宽。** 列表页与正文页共用外框，并用同一套网格求主列宽度，切换页面时页面不缩放、不偏移。
- **面板独占唯一的滚动条。** 宿主会裁掉中间列的溢出；面板填满它并滚动，同时保留稳定的滚动条槽位，使短页面与长页面同宽。

## 开发

```bash
pnpm --filter @veren/forum-ui test
pnpm --filter @veren/forum-ui typecheck
pnpm --filter @veren/forum-ui build
```

源码的 JSDoc 一律双语（中/英）。
