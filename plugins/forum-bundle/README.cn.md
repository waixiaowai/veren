# @veren/forum-bundle

一步安装：宿主服务、应用页面与 Web 页面，按依赖顺序组合。

## 什么时候用它

当一个 DSH profile 需要一次拿到整套论坛技术栈时安装本包。它是**纯配置**组合包——零运行时代码——其 patch 插入五条 loader 行：

| 行 | 包 | 是什么 |
| --- | --- | --- |
| `veren-orm-sqlite` | `@veren/orm/driver/sqlite` | 注册 `sqlite` 方言；ORM 核心自己不会注册任何方言 |
| `veren-orm` | `@veren/orm/cordis` | `ctx.verenOrm` 服务——论坛打开的那一条数据库连接，与 `@veren/auth-core` 共用。它**在没有 `dataSource` 时会在 `apply()` 里抛错**，因此该行自带一份配置 |
| `forum` | `@veren/forum` | 根宿主服务：拥有十六个领域包，打开数据库，提供 HTTP 面与 Remote 命名空间 |
| `forum-app` | `@veren/forum-app` | 设计的页面，登记进应用框架 |
| `forum-ui` | `@veren/forum-ui` | Web 图形界面里的侧栏入口与站点页面 |

只要宿主服务，或偏好自己在 patch 里拼这些行时，跳过本包。

## 行顺序为什么是这样

顺序是依赖顺序，不是偏好：
- `forum-app` 硬注入 `apps` 与 `forum`，因此只有在框架层**与**宿主服务都在位之后才激活。
- `forum-ui` 读取宿主挂载的 Remote 命名空间，并渲染在宿主的槽位、语言与主题体系里。

## 框架行不在这里

`app-registry` / `page-registry` / `task-center` / `app-host` 由 `@veren/app-host-bundle` 独占，而本组合包把它声明为依赖。dsh plugin 的 reconciliation 会把每个声明了 `dsh.bundle.patch` 的已装依赖变成自己的 profile 层，因此装本组合包会连带装上框架，且无论同装多少应用组合包，`app-host` 行都只插一次。在这里重插会在有人装第二个应用组合包的那一刻变成双插。

## 组合包用例钉住了什么

这套技术栈代价最高的错误是「悄悄装成普通依赖」：缺少 `dsh.bundle.patch` 时 Loader 永远不挂载那些行，安装报告成功而论坛根本不存在。因此用例断言：该声明存在、三条行、它们的顺序与包名、每行都保持启用、框架行不在此处，以及依赖清单恰好是框架组合包加三个成员。

## 开发

```bash
pnpm --filter @veren/forum-bundle test
```

本组合包没有构建步骤，也没有运行时代码。
