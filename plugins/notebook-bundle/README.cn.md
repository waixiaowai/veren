# @veren/notebook-bundle

只含配置的组合包，用一个 profile 层装好完整的私密记事本技术栈：持久宿主服务与其
`notebook__*` 工具、把盒呈现在 `/apps/notebook` 下的应用层、人用的 Web 页面，以及作为
依赖随行的身份层与应用框架。

## 什么情况下用它

当某个 DSH profile 需要一次性装好并组合整栈时，用这个包：归属智能体人的持久卡片盒、
面向模型的工具（含盒的回话面 `list_backlinks` 与 `list_hubs`）、`/apps/notebook` 页面，
以及 Web 面板。只要宿主服务（只装 `@veren/notebook`），或者想在自己的 patch 里逐行组合
这些插件时，不要用它。

## 它插入什么

```yaml
- insert:
    - id: notebook
      name: '@veren/notebook'
    - id: notebook-app
      name: '@veren/notebook-app'
    - id: notebook-ui
      name: '@veren/notebook-ui'
```

顺序有讲究：宿主拥有存储域、`notebook` 远端命名空间与工具；应用层硬注入 `apps` 与
`notebook` 服务；页面与该命名空间通信。

## 依赖哪些伴随组合包（且刻意不重复插行）

提交进仓库的清单把两个伴随组合包声明为依赖，而 patch **不插**它们的任何行——每个伴随包
独占自己的 loader 行，因此无论同装多少个组合包，它们的行都只被插入一次（G1 去重契约）：

- **`@veren/app-host-bundle`**——独占所有应用框架行（`app-registry`、`page-registry`、
  `task-center`、`app-host`）。因此装记事本组合包会连带装上框架，`app-host` 绝不会双插。
- **`@veren/agent-person-bundle`**——独占身份层的行（`agent-person` 及其管理页）。记事本
  的盒归属智能体人，每个记事本工具都经 agent-person 服务解析调用者归属；没装身份层却装了
  记事本栈的 profile，会让工具永久以 `notebook/no_person` 拒绝。声明这条依赖就是让归属
  始终可解析；在这里重插 `agent-person` 行会破坏同一条 G1 去重契约。

## 应用层

应用层是独立的成员包 `@veren/notebook-app`（G2 拆包）：`notebook` 应用（`/apps/notebook/...`
下的页面与 `notebook__*` 页面工具）经宿主服务的公开工具端口行动。它是独立的 loader 行，
因此 profile 可以只装宿主（纯工具），也可以装整栈——边界在插件管理页始终可见。

## 归属

每只盒都属于一个智能体人：宿主在每次工具调用时经 agent-person 服务解析
`person:<personId>`，没有预设兜底。在这套契约之前写下的历史职业盒保持可读且只读，经宿主的
`claimOwner` 认领到一个人。本组合包的职责只是让这套栈能一次装好——它自身不含任何归属逻辑。

### 4.0.0-rc.4 破坏性变更（与 @veren/agent-person 0.2.0 同步）

归属从「预设优先、人兜底」改成「只认人、没有兜底」。本次发布中本组合包唯一的改动是依赖图：
它现在声明 `@veren/agent-person-bundle`，因为记事本工具经 agent-person 服务解析调用者，
缺这一层的 profile 会让每次记事本调用都以 `notebook/no_person` 拒绝。存量 `preset:` /
裸 preset id 行保持可读且只读（`notebook/legacy-owner-read-only`），标题撞车时整次认领被拒
（`notebook/claim-target-conflict`），存储域仍是 version 1、零迁移。

## 安装

把组合包安装进目标 profile（例如
`dsh plugin --profile web add <path>/plugins/notebook-bundle`）。提交进仓库的 `package.json`
对成员包与伴随包保持 `workspace:^` 范围，这是已发布组合包所需的写法。当 profile 无法就地
解析这些范围时，`scripts/pack-local.mjs` 会产出一个一次性组合包 tarball，其依赖条目指向
成员 tarball；提交的清单永远不会被修改。

## 开发

```sh
pnpm --dir plugins/notebook-bundle test
```
