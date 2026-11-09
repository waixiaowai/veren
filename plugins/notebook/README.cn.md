# @veren/notebook

给每个**智能体人**一只私密、持久的卡片盒——落在记事本域上的卡片笔记法契约：
卡片原子化，标题就是卡片的链接地址，正文携带 `[[标题]]` 链接，派生的 `links` 缓存应答
反链/枢纽查询——盒在回话。人就是 `@veren/agent-person` 提供的持久身份层；职业（agent
preset）只说明这个人能做什么。同一份记录集合既经 `notebook` 远端命名空间提供给人，也经
由挂载方注册的导出工具构建器提供给模型。

## 什么情况下用它

当部署以「智能体人」运行会话，并且每个人需要一只跟着人走（不跟工作区、不跟职业）的私密
卡片盒，把卡片连成知识网络，人还要在 Web GUI 里打开同一只盒时，用这个包。共享笔记、团队
笔记、挂在项目上的笔记不要用它；它也不是任务清单，更不是全文搜索引擎。本包不注册页面
作用域的应用面；它可以注册可选的全局咨询/写入面（`globalTools.enabled`，默认开）。如果
模型需要经 `/apps/notebook` 页面会话够到卡片盒，装 **`@veren/notebook-app`**（或在自己的
宿主代码里挂载导出的构建器）。

## 4.0.0-rc.4 破坏性变更（与 @veren/agent-person 0.2.0 同步）

归属从「人优先、预设兜底」改成**只认人、没有兜底**。在这次发布之前，盒可以退回会话钉住的
职业（一个预设）；那条兜底分支已经删除。整次变更一次说清：

- **唯一可写归属：`person:<personId>`。** 经 agent-person 的 `ownerOf(sessionId)` 解析。
  不存在第二个可写命名空间，也没有默认归属。
- **没有绑人就没有记事本。** 未绑人的会话——或根本没有组合 agent-person 的部署——以
  `notebook/no_person` 拒绝；文案要求调用方先给会话绑定一个人再重试。工具面绝不悄悄把数据
  按职业归档。
- **存量数据只读保留。** 写在 `preset:<presetId>` 或裸 preset id 下的行保持可读：不删除、
  不迁移、不自动认领。往这类盒写入以 `notebook/legacy-owner-read-only` 拒绝。
- **历史盒可以认领到人。** `claimOwner({ from, personId })` 在一次存储写入里把每张卡、
  每条派生链接行与每条账表行搬到 `person:<id>`。标题撞车时整次拒绝，码
  `notebook/claim-target-conflict`（一张卡都不丢）；认领已是人归属的盒以
  `notebook/legacy-owner-read-only` 拒绝；目标人不存在以 `notebook/claim-target-conflict`
  拒绝。
- **存储原地不动。** 域仍是 version 1，零迁移。归属列表现在返回「每个已知的人一只盒 +
  数据仍然记得的每只历史盒」，人的盒排在前。
- **两个面都跟随。** 应用页面不再从会话头的预设推出归属：未绑人的页面会话如实陈述
  「归属未知」并给出绑定指引，不读任何盒。Web 面板的归属选择器列出人盒与历史盒，并且只在
  选中历史盒时出现「认领到某人」控件。

更早的破坏性变更（给从更老版本升级的读者）：**0.2.0** 退役全局 `notebook_*` 工具（五件
工具只活在记事本页面会话里，形如 `notebook__*`）；**3.0.0** 让全局面在
`globalTools.enabled`（默认开）后面回归，五件咨询/写入工具——
`notebook__list_notes`、`notebook__find_cards`、`notebook__read_note`、
`notebook__write_note`、`notebook__capture_note`——挂进每个会话，并被页面同名的页面作用域
注册遮蔽。`rewrite_note`、`delete_note`、`promote_note` 与 `archive_note` 仍只在页面
（删除与改写/移除卡片的转移是 L2 契约）。

## 三类生命周期（Ahrens，4.0.0 起）

卡片带 `kind`，三态一状态机：

- **闪念 fleeting**——进料口。`capture_note` 快收（标题可省、链接可悬空），对链接图不可见（不可被 `[[…]]` 解析、不进枢纽/反链/谜面）。2 天保鲜窗（`FLEETING_DAYS`）只把它浮到进料队列顶部，**从不自动删除**——终局只有两个：`promote_note` 炼成永久卡，或 `delete_note` 扔掉（已蒸掉想法的滤渣）。
- **永久 permanent**——化合产物，图中唯一永不退役的公民。`write_note` 直出（写入时纪律），或从闪念 `promote_note` 炼成。存量 v1 卡全部按永久落位（schema 默认，零迁移）。
- **项目 project**——在制品，`anchor` 存 task-workbench taskId（弱锚，仅格式校验）。结项走 `archive_note`：`distilledInto` 必须点名已承接洞见的永久卡（蒸馏回流是硬要求），证据成立才删卡。

标题唯一性收敛为"链接目标卡（非闪念）内唯一"——闪念不是地址，同题不歧义。每次转移与每条被新直链闭合的谜面都记入追加式 `ledger` 账表；`box_stats` 读出类别构成、密度、进料深度与 7 天速率——飞轮转没转，数字裁决。

## 归属与隔离

卡片的归属是会话绑定的人，永远是 `person:<personId>`。工具构建器没有归属参数：
`src/tools.ts` 在每次调用时从活着的 Agent 解析归属——`callerOf(ctx, agent)` 读
`ctx.get(AGENT_PERSON_SERVICE)`、调用 `persons.ownerOf(sessionId)`，并要求返回的引用带
`person:` 前缀。服务缺席与未绑人两种情形都收敛为 `notebook/no_person`；不存在兜底分支。

存储键由 `encodeURIComponent(owner) + "/" + cardId` 组成，因此拿着别人卡片 id 的调用者
只会按自己的归属拼出键，命中的是「不存在」。Web 页面确实允许人选择看谁的卡片盒；这正是
页面的职责，不是工具的能力。

职业命名的是能力，不是身份：按职业归档的数据会活得比作者更久，并在所有跑该预设的人之间
串门——这正是兜底被退役的原因。卡片也不挂在任何工作区上：同一个人在任何工作区、任何会话
里都是同一只盒。

本宿主刻意**不** inject `agent-person`：本域的远端读接受显式归属，在没有身份层的 headless
部署里依然可用；工具面在调用时解析调用者的人，部署没有时拒绝——那正是需要答案的最早时点。
因此本宿主的 inject 列表仍是 `storageDomain`、`agentPresets`、`tools`。

## 历史职业盒与认领

两种历史拼法保持可读、永不再写：`preset:<presetId>` 与裸 preset id（人之前的契约两种都
写过）。`src/owner.ts` 拥有整套归属命名空间契约：

- `PERSON_OWNER_PREFIX`（`person:`）是唯一可写命名空间；`PRESET_OWNER_PREFIX`（`preset:`）
  是已退役的历史拼法。
- `isPersonOwner()`、`isLegacyOwner()`（一切非人拼法都是历史）、`ownerIdentity()` 与
  `ownerLabel()` 负责分类与展示标签。
- `ownersOf(table, declaredPresets, persons)` 返回页面的归属列表：每个已知的人一只
  `OwnerView`（`kind: 'person'`、`name`、`declared: true`、`noteCount`、`lastActiveAt`），
  然后每只数据记得的历史盒一只（`kind: 'legacy'`、`declared` = 预设名册是否仍声明该职业）。
  人的盒在前，因此一张卡都没写过的人也看得到自己的空盒；历史盒只从数据本身补出，绝不凭空造。

`src/notes.ts` 把读与写分开：`requireOwner()` 接受两种拼法（升级中的部署一张卡都不丢），
`requireWritableOwner()` 只接受 `person:`，对历史盒以 `notebook/legacy-owner-read-only`
拒绝并点名补救办法（把盒认领到一个人）。

`src/claims.ts` 提供唯一合法的易手途径：`claimLegacyBox(tables, from, to)` 在调用方的
单次存储写入内，把盒的笔记、派生链接行与账表行搬到目标人。被拒的认领把历史盒原样留着，
并且没有一步是自动的——人由人来点，因为只有人知道那些卡片是谁写的。人已离开名册的「人归属」
盒以 `declared: false` 继续列出；卡片仍属于那个人，绝不能消失。

## 卡片、标题与链接

- **标题即链接地址。** 标题在一个人自己的盒内唯一（撞题以 `notebook/title-conflict` 拒绝），
  写卡时正文里的每个 `[[标题]]` 都必须解析到同归属的既有卡片（否则以
  `notebook/link-unresolved` 拒绝，并给出相近的既有标题）。悬挂链接永不入库。
- **改名自动跟随。** 改名会重写每张引用卡的正文并重指缓存行，`[[旧标题]]` 永不悬挂；
  引用方的更新时间随改写前移。
- **删除有守卫。** 仍有卡链接目标时，`delete_note` 以 `notebook/card-referenced`
  拒绝（点名引用方）。
- **转义与代码。** `[[1,2],[3,4]]` 保持字面（内文带括号）；字面双括号写 `\[[像这样]]`。
- **反链是派生的，绝不是事实源。** `links` 表是每次写入维护的可丢弃缓存；
  `tests/cards.spec.ts` 的属性测试在随机操作史上持续钉住「缓存 ≡ 全图扫描」。

## 工具构建器

本包为每个操作导出一个构建器——一共十二个。每个构建器返回一个执行时按调用者限定的
`defineTool` 产物；本文件不做任何注册。挂载方把产物 define 进应用目录并挂进页面会话，
注册表由此拼出对外名 `notebook__<本地名>`。每个工具都作用于调用者自己的盒；没有一个接受
归属参数。

| 构建器 | 工具（本地名） | 用途 |
| --- | --- | --- |
| `buildNotebookListDefinition` | `list_notes` | 列出调用者自己那只盒，最近更新的在前。 |
| `buildNotebookFindDefinition` | `find_cards` | 按标题片段找卡（精确包含、上限 20 行）——写前查重与按地址找旧卡是同一个廉价查询。 |
| `buildNotebookReadDefinition` | `read_note` | 读一张卡的完整正文。 |
| `buildNotebookWriteDefinition` | `write_note` | 写一张卡（标题须唯一；`[[标题]]` 链接必须可解析）。 |
| `buildNotebookRewriteDefinition` | `rewrite_note` | 替换标题、正文，或两者；改名让入链自动跟随。 |
| `buildNotebookDeleteDefinition` | `delete_note` | 永久删除一张卡；被引用时被拒。 |
| `buildNotebookBacklinksDefinition` | `list_backlinks` | 链到某张卡的那些卡。 |
| `buildNotebookHubsDefinition` | `list_hubs` | 盒的入口，按入链数排名。 |
| `buildNotebookCaptureDefinition` | `capture_note` | 捕获闪念（进料）：标题可省（首行铸出）、`[[链接]]` 可悬空、不入链接图。 |
| `buildNotebookPromoteDefinition` | `promote_note` | 把闪念炼成永久卡：此刻适用完整写入纪律（一卡一想法、链接全解析），卡片入图。 |
| `buildNotebookArchiveDefinition` | `archive_note` | 归档项目卡：`distilledInto` 须点名承接洞见的永久卡（蒸馏回流证据），然后删卡。 |
| `buildNotebookStatsDefinition` | `box_stats` | 盒的呼吸读数：类别构成、链接密度、进料队列、7 天生命周期速率。 |

`rewrite_note` 接受可选的 `expectedUpdatedAt`。传入后，如果卡片在读取之后又被改过，
工具会以 `notebook/conflict` 拒绝，而不是覆盖更新的版本。

## 记事本应用：唯一的应用注册面

应用面（带 `/apps/notebook/...` 页面与 `notebook__*` 页面工具的 `notebook` 应用）住在
独立的 **`@veren/notebook-app`** 包里（G2 拆包），它是唯一注册应用（目录项与页面）的面。
本宿主完全不声明应用框架 inject（G2）：即使在框架缺席的 headless 部署里也照常激活；
`tests/app.spec.ts` 钉死了这条契约（在没有 `apps` 服务的上下文上激活、不向应用目录登记、
全程无注入等待告警；其中「工具注册表为空」的断言在可选全局面关闭时运行，因为全局面开启时
确实会注册进 `ctx.tools`）。把记事本变成应用要装 `@veren/notebook-app`——该包硬注入应用
框架与 `notebook` 服务。

| 页面 | URL | 页面工具 |
| --- | --- | --- |
| 卡片列表（入口） | `/apps/notebook/list` | `notebook__list_notes`（支持 `kind` 过滤）、`notebook__find_cards`、`notebook__write_note`、`notebook__capture_note`、`notebook__list_hubs`、`notebook__box_stats` |
| 卡片详情 | `/apps/notebook/note/:noteId` | `notebook__read_note`、`notebook__rewrite_note`、`notebook__delete_note`、`notebook__list_backlinks`、`notebook__promote_note`、`notebook__archive_note` |

注册走单入口：`notebook-app` 的 `src/app.ts` 只调用 `ctx.apps.register`、
`ctx.apps.tools(id).define` 与 `ctx.apps.pages(id).register`，三步收在单个 `ctx.effect` 里，
任何一步失败都逆序回滚已完成的步骤（不留半接线）；页面注册器在内部镜像进页面注册表，
因此应用绝不会出现在目录里却无法按 URL 解析。插件卸载时整层按逆序摘除。

## 存储

插件打开一个名为 `notebook` 的存储域（version 1，与 2.x 相同——2.x 介质原生打开，
不存在迁移运行），含 `notes` 表、派生的 `links` 缓存表，以及全局 `linksSyncedAt`
标记——首次以 3.0.0 打开时它触发一次性的链接重建。JSON 后端下文件是
`$DSH_HOME/storages/notebook.json`；SQLite 后端下是 profile 数据库里的同名域。Harness 重启、
浏览器刷新、删掉项目目录之后卡片都还在。

域打不开时，服务记录失败原因，所有操作返回 `notebook/storage-unavailable`；Harness 的其余
部分继续运行。

## 已知边界

- **没有绑人。** 每次工具调用都以 `notebook/no_person` 拒绝，并带上「先给本会话绑定一个人
  再重试」的指引；页面会话如实陈述「归属未知」，不读任何盒。没有可由预设推出的归属可退回。
- **迁移之后的历史职业盒。** 仍可读，但只读：写入以 `notebook/legacy-owner-read-only`
  拒绝，认领到一个人是回到可写的唯一途径。如果目标人已持有同标题的卡，整次认领以
  `notebook/claim-target-conflict` 拒绝并点名撞车的标题。
- **人离开了名册。** 卡片保留，不丢。Web 页面把归属显示为「已不在名册，笔记仍保留」，
  人仍可查看或删除这些卡片。同名的人重新出现时，看到的还是同一只盒。
- **卡片很长。** 标题上限 200 字符，正文上限 100,000 字符。宿主以
  `notebook/body-too-long` 拒绝并说明实际长度；页面显示实时计数。
- **空白卡片。** 标题必填，正文可以为空。只有空白的标题以 `notebook/title-required` 拒绝。
- **两边同时改。** 页面保存时带上 `expectedUpdatedAt`；过期保存以 `notebook/conflict` 拒绝，
  页面保留草稿。工具也支持同一个可选守卫；不传时后写覆盖先写。
- **链接指向不存在处。** 写入以 `notebook/link-unresolved` 拒绝并给出相近既有标题；
  先写目标卡，或用 `\[[` 转义字面。
- **标题撞车。** 标题即地址：写入以 `notebook/title-conflict` 拒绝并点名持题的卡。
- **删除被引用的卡。** 以 `notebook/card-referenced` 拒绝并点名引用方；先去掉那些链接。
- **存储打不开。** 读写都以稳定错误码失败；页面显示失败原因和重试按钮。

## 开发

```sh
pnpm --dir plugins/notebook typecheck
pnpm --dir plugins/notebook test
pnpm --dir plugins/notebook build
```

本包在 Harness 工作区之外构建：`scripts/build.mjs` 用检出仓库自带的 TypeScript 逐文件转译，
类型检查通过 `tsconfig.paths.json` 对着检出仓库的真实源码运行。

## 验证

被钉住的行为都在本包的 `tests/` 规格里：卡片与链接规则、生命周期状态机、归属契约
（`owner-contract.spec.ts`）、与 agent-person 的归属组合（`ownership-composition.spec.ts`），
以及框架缺席时的激活面（`app.spec.ts`）。应用层的验收面在 `plugins/notebook-app/tests/`。
