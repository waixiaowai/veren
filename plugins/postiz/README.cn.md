# @veren/postiz（内容排期发布）

面向 DeepSeek Harness 部署的跨渠道内容排期与发布工作台：写一份内容、选几个
渠道、交给时刻去发布，再把平台回执收回来。

## 什么情况下用它

当一个 DSH 部署需要把「一份草稿 + 一个时刻」变成「同一份内容在那一刻投递到
若干渠道，并记下平台的回答」时用它。它拥有持久发布库、按渠道的适配器、撰写
复核、排期语义（时隙 / 改期 / 重复链）以及带失败分类与补偿扫描的发布执行器。

如果部署里没有任何对外投递目标（没有渠道可发），或者已经有托管排期服务回答
这些调用，就不要用它。

## 组成

| 层 | 源码 | 职责 |
| --- | --- | --- |
| domain | `src/domain/` | 闭集词汇：状态、错误码、时刻、契约。纯函数，可单测。 |
| store | `src/store/` | 一个 DSH 存储域（`postiz`），装发布库各表。 |
| channel | `src/channel/` | 适配器注册表 + 内置 mock 适配器（真实平台适配器实现同一契约）。 |
| authoring | `src/authoring/` | 四项复核、整组落库、就地更新。 |
| scheduling | `src/scheduling/` | 时刻语义、时隙建议、改期、重复链、作业登记。 |
| delivery | `src/delivery/` | 作业体：投递、异步回执轮询、失败分类、结果落定、补偿。 |
| notify | `src/notify/` | 发布成功/失败通知进宿主任务中心。 |
| app | `src/app.ts`、`src/page-*.tsx`、`src/tools*.ts` | Veren 应用：`/apps/postiz/calendar` 与 `/apps/postiz/post/:postId` 两个页面，加 `postiz__*` 工具面。 |

## 一次发布怎么走

1. **提交。** `submit_post`（或 `authoring.submit`）逐渠道复核——设置、字数上限、
   媒体规则、空内容。任何一条拒绝就整组失败并带回逐渠道拒绝清单；一行都不落库。
2. **落库。** 一个内容组展开为每渠道一条根记录；再次提交携带内容项标识时走
   就地更新，不新增行。
3. **登记。** 每条根在 `@veren/effects` 队列里按根 id 占一个作业。登记失败绝不
   回滚内容——补偿扫描会补。
4. **投递。** 队列处理器先等到时刻（`Later`，30 秒粒度），检查渠道可用性，
   调适配器；**投递前**先把尝试账写成 running。拿到 pending 回执就把作业换成
   只读轮询阶段；拿到最终回执才写平台标识与链接。
5. **落定。** 每条退出路径都落 `PUBLISHED` 或 `ERROR` 并带原因。判不出来的结果
   是 `UNCONFIRMED_OUTCOME`，永不自动重投。
6. **补偿。** 每小时扫一次：已到点但没有等待作业的 `QUEUE` 根，补登记作业。
   它只做加法与字段纠正，不新建内容、不删已发布内容。

## 三条铁律

1. **发布库是排期的唯一事实。** 作业只保存进度与计时器；重启后所有等待作业都从
   发布库重建。
2. **平台已受理就结束。** 一旦平台受理，任何后续异常都不许再投一次——尝试账就是
   证据。
3. **判不出的结果不是重试理由。** 超时或查询预算耗尽落「未确认」，并提示作者先到
   平台核对。

## 渠道

内置 `mock` 适配器的存在，是为了在没有真实平台时也能把整条链走通（它还能注入
`reject` / `timeout` / `pendingSeconds` 失败，供验收用）。真实平台适配器实现同一个
`ChannelAdapter` 契约——能力声明、publish、comment、状态查询、收尾——然后注册进
注册表。通用代码里没有任何按平台名分支的写法。

## 包内结构

- `src/index.ts` —— 插件入口：开域、组面、打开投递队列、注册应用/工具/页面、起泵与扫描。
- `src/runtime.ts` —— 组装出的面（存储、注册表、绑定的 submit / schedule / delete 闭包）。
- `src/config.ts` —— `@deepseek-ai/schemastery` 配置：补偿宽限窗、扫描周期、泵 kick 节拍。

## 常用命令

```bash
pnpm --dir plugins/postiz test        # vitest 单测 + 验收 spec
pnpm --dir plugins/postiz typecheck
pnpm --dir plugins/postiz build
```

## 安装

装组合包，不装本包：

```bash
pnpm --dir deepseek/deepseek-harness dsh plugin --profile web add plugins/postiz-bundle
```

组合包声明了 `@veren/app-host-bundle`：应用框架的行（应用注册表、页面注册表、
任务中心、app-host）由那一个组合包独占插入，永远不会重复插行。

## 已知缺口

- 只有固定组织 id（`main`），多组织成员关系还没接到主体上。
- 目前只有 `mock` 一个适配器；真实平台适配器需要先补齐 OAuth 与令牌治理
  （设计方案的 channel 模块）才可能真发布。
- 通知只有站内（任务中心），邮件通道未接线。
