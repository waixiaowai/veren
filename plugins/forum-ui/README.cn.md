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
| `basic.tsx` | components/basic.md | `Button`、`Field`、`Spinner`、`Card`、`Badge`、`EmptyState`、`ToastStack`、`useToasts` |
| `display.tsx` | components/basic.md §2 | `Avatar`、`Chip`、`Tag`、`Stat`、`Skeleton`——让列表读起来像社区的标记 |
| `icons.tsx` | ui.md §7 | 线性图标族（回复、浏览、点赞、置顶、热议、成员、邮件等），内联 SVG |
| `toolbar.tsx` | components/composite.md | `FeedTabs`、`CategoryChips`——排序与板块筛选 |
| `composite.tsx` | components/composite.md | `MainShell`、`TopicList`、`TopicCard`、`PageState`、`ConfirmDialog` |
| `business.tsx` | components/business.md | `ReplySection`（已采纳答案钉在列表之上） |
| `console.tsx` | components/business.md §3.3 | `ConsoleDataPage`——按资源、列与权限参数化的运营台表格 |
| `inbox.tsx` | components/business.md §2 | `InboxSection`——站内信列表、未读数与全部已读 |
| `aside.tsx` | components/composite.md §2 | `HomeAside`、`WidgetCard`——首页侧栏（热议、成员、关于） |
| `time.ts` | ui.md §6 | 列表的相对时间与悬停的绝对时间 |
| `live-map.ts` | components/pages.md | API 行到组件形状的纯投影，以及失败文案 |
| `pages.tsx` | components/pages.md | `FeedPage`、`TopicPage`、`InboxPage`、`ConsolePage`——薄封装，不发请求 |
| `styles.ts` | ui.md §1.1、§9 | 样式表，令牌在前；`styles-shell/base/feed/detail.ts` 承载四节 |
| `locales.ts` | ui.md §6 | 类型化双语字典，因此漏译是编译错误 |

## 它遵守的规范

- **没有字面颜色。** 用例断言组件规则引用 `var(--forum-*)`，且不含十六进制或 `oklch()` 值。
- **减少动态效果时全部动画坍缩为直接切换**，转圈也停止。
- **焦点环永不移除**——没有替代方案的 `outline: none` 是用例失败，而不是评审意见。
- **空态说明这块区域是干什么的以及下一步做什么**，因为设计排除了只写「没有数据」。
- **已采纳的答案被提到列表之上**，因为让读的人自己滚下去找答案，等于没有回答。
- **每一层都是数据进、回调出。** 没有组件去取数；页面不拥有请求。

## 开发

```bash
pnpm --filter @veren/forum-ui test
pnpm --filter @veren/forum-ui typecheck
pnpm --filter @veren/forum-ui build
```

源码的 JSDoc 一律双语（中/英）。
