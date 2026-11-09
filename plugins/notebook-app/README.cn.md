# @veren/notebook-app

记事本**应用层**（G2 拆包），也是记事本**唯一的注册面**：把记事本注册为一等应用——
`/apps/notebook/...` 下的卡片列表入口页与卡片详情页，带经 `@veren/notebook` 服务公开
工具端口行动的应用级 `notebook__*` 页面工具。

## 注册什么

- **应用** `notebook`（工具前缀 `notebook`），入口页 `list`。
- **页面**
  - `list` —— `/apps/notebook/list`（入口）：调用者所属之人的卡片列表，打开即送达盒的
    入口（枢纽）、进料口、待加工区与谜面；工具 `notebook__list_notes` /
    `notebook__find_cards` / `notebook__write_note` / `notebook__capture_note` /
    `notebook__list_hubs` / `notebook__box_stats`。
  - `note` —— `/apps/notebook/note/:noteId`：单张卡的标题/正文/时间戳与出链、反链两段；
    工具 `notebook__read_note` / `notebook__rewrite_note` / `notebook__delete_note` /
    `notebook__list_backlinks` / `notebook__promote_note` / `notebook__archive_note`。
  - 两页还挂页面作用域的任务回报面（`task_take`、`task_complete`、`task_fail`），投递到
    记事本页面的任务由此收口。
- **应用级工具**——`@veren/notebook` 的十二个构建器（唯一的面向模型实现）：注册时以全名
  `notebook__<本地名>` 备好，经 `bindNotebookServices` 绑进页面模块槽位；各页组件体在唯一
  一次渲染里经 `agent.ctx.tools.register` 自行登记自己的那一组（随 agent fiber 生灭）；
  绝不注册进 `ctx.tools`。归属永远取自调用会话绑定的人，绝不是参数。

## 归属解析与「未绑人」状态

页面经 `src/owner.ts` 的 `resolveOwner(agent)` 问 agent-person 的 `ownerOf`——与页面工具
取调用者同源。结果是三种如实状态之一：

- `bound`——会话绑定的人；页面读那个人的盒。
- `unbound`——会话未绑人；首屏如实陈述「归属未知」，送达 `UNBOUND_HINT`（把本会话绑定到
  一个人，然后重开本页 URL），并且完全不读任何盒。
- `unavailable`——部署没有组合 agent-person；同样如实陈述、同样给出指引。

绝不拿预设顶替人：页面过去自带的那份「人优先、预设兜底」副本已随本次变更删除。未绑人的
页面因此显示一张明确「未知」的空首屏，而不是会话碰巧钉住的某个职业的盒。

认领历史职业盒是宿主方法（`claimOwner`），不是页面工具：面向模型的页面不提供它。

## 承诺对齐（§3.9）

目录面、逐页挂载面与说明的措辞是同一件事：目录里的每个工具恰好挂在一页上，挂载的每个
工具都被该页说明点名，说明也绝不答应页面没有的工具。三个方向都由 `tests/app.spec.ts`
钉死。

## 依赖与失败语义

本插件**就是**应用层，因此应用框架、宿主服务、预设名册、页面注册表与任务中心都是声明的
硬 inject（`apps`、`notebook`、`agentPresets`、`taskCenter`、`pageRegistry`）：任何之一
缺席时本插件保持 pending——在插件页响亮可见——绝不半激活。宿主包 `@veren/notebook` 不装
本包也照常工作：它可以注册可选的全局咨询/写入面（`globalTools.enabled`，默认开），但绝不
注册页面作用域的应用面——那是本包的职责。没有本包，任何 agent 都无法经
`/apps/notebook` 页面会话够到记事本。装上本包，记事本才成为应用。

注册走单入口（`ctx.apps.register` → 工具以全名备好并绑进页面模块槽位 →
`ctx.apps.pages(id).register`），收在单个 `ctx.effect` 里，后一步失败即逆序回滚已完成步骤。

## 4.0.0-rc.4 破坏性变更（与 @veren/agent-person 0.2.0 同步）

归属现在只认会话绑定的人、没有兜底。应用层跟随宿主：页面经 agent-person 的 `ownerOf`
解析归属，绝不从会话头的预设推出；未绑人或没有身份层的会话得到「归属未知」首屏与绑定
指引。页面工具本身对这类调用以 `notebook/no_person` 拒绝；历史职业盒只读
（`notebook/legacy-owner-read-only`），要经宿主的 `claimOwner` 认领到一个人，标题撞车时
整次拒绝（`notebook/claim-target-conflict`）。

## 什么时候装哪几个包

| 需求 | 安装 |
| --- | --- |
| 只要记事本领域、无任何面向模型的工具（headless / 框架缺席部署） | 只装 `@veren/notebook` |
| Web GUI 里记事本作为应用出现，agent 经 `/apps/notebook` 页面会话使用它 | `@veren/notebook-bundle`（Host + 本包 + `notebook-ui`，身份层经 `agent-person-bundle`、框架经 `app-host-bundle` 连带装上） |

## 开发

```sh
pnpm --dir plugins/notebook-app test        # vitest：「框架在场」验收面
pnpm --dir plugins/notebook-app typecheck   # 对真实 Harness 源码跑 tsc
```
