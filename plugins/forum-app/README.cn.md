# @veren/forum-app

把论坛注册成一流的应用：设计的页面，登记进本宿主的应用框架。

## 什么时候用它

当论坛的页面需要能作为页面会话打开时安装本包——首页流、话题详情、搜索、成员收件箱，以及运营台。

**不要**用它承载规则。它不拥有任何业务逻辑：每次读取都转发给 `@veren/forum`，每个页面渲染那份服务所回答的内容。

## 它包含什么

| 模块 | 内容 |
| --- | --- |
| `catalog.ts` | `FORUM_PAGES`——带设计章节追溯的页面目录——以及应用定义 |
| `pages.ts` | `BROWSE_PAGES`、`MEMBER_PAGES`、`ALL_PAGES`、`UNREGISTERED_EXPLICITLY` |
| `pages-browse.tsx` | 首页、话题列表、话题详情、文章、搜索 |
| `pages-member.tsx` | 收件箱、收藏，以及运营台页面 |
| `runtime.ts` | 页面正文读取的服务槽位，以及首屏投递 |
| `index.ts` | Loader 运行的注册 effect |

## 一个页面如何工作

页面正文**一次性、同步**渲染；其元素树被序列化成模型读取的 Markdown。由于正文不能 await，任何需要数据库往返的东西都在
effect 里发起一次**首屏读取**，并作为后续消息投递事实。失败的读取以带原因的文本送达——一个带诚实解释的空页面比一个坏掉
的会话更有用。

## 它遵守的规范

- **每个 URL 都由目录派生。** 手写且与目录漂移的 `url` 是一条 404 却没有编译错误的页面，因此元数据是算出来的。
- **承诺=挂载。** 应用的 `instructions` 点名的能力，每一项都是真正登记的页面。
- **有两个页面刻意不登记**（`compose`、`tasks`），理由写在 `pages.ts` 里而不是留给别人重新发现——占位页只会在会话列表里
  留下死胡同。
- **调用者来自会话，永不来自参数。** 页面 URL 可以点名目标；它永不能点名归属。

## 开发

```bash
pnpm --filter @veren/forum-app test
pnpm --filter @veren/forum-app typecheck
pnpm --filter @veren/forum-app build
```

源码的 JSDoc 一律双语（中/英）。
