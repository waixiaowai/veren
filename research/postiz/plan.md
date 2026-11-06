# Postiz 系列在 Veren 上的实现计划 / Implementation Plan

> 设计蓝本：`deepseek\gitroomhq\postiz-app\design\`（方案总览见 design/index.md）
> 实现：`plugins/postiz`（`@veren/postiz`）+ `plugins/postiz-bundle`
> 状态：第 1 轮完成，59 条 spec 全绿，typecheck/build/门禁通过
> 最近更新：2026-11-06

## 1. 先立即做什么（已完成）/ Immediate Steps（done）

按设计的三条硬约束（先落库后启动作业、作业号绑内容根、发布库是唯一事实）落地：

| 步骤 | 内容 | 状态 | 证据 |
| --- | --- | --- | --- |
| P0 | 包骨架：domain（纯词汇）→ store（storage 域）→ 核心域服务 → app（页面+工具）→ bundle | 完成 | `plugins/postiz/src/**`、`plugins/postiz-bundle/**` |
| P1 | 发布库：posts/integrations/post_errors/oauth_states/attempts/jobs 六表 + 幂等键 | 完成 | `src/store/schema.ts`、`src/store/store.ts` |
| P2 | authoring.submit：四项复核 → 整组落库 → 作业登记；就地更新幂等 | 完成 | `src/authoring/*`、`tests/authoring.spec.ts` |
| P3 | delivery：到点投递 → 异步轮询 → 失败分类 → 落定 + 补偿扫描 | 完成 | `src/delivery/*`、`tests/delivery.spec.ts` |
| P4 | channel：适配器契约 + 内置 mock（可注入 reject/timeout/pending） | 完成 | `src/channel/*` |
| P5 | 页面：日历页 + 详情页（prompt 组件页）+ 七个 `postiz__*` 工具 | 完成 | `src/page-*.tsx`、`src/tools*.ts`、`tests/composition.spec.ts` |
| P6 | 对照验收表逐项记录证据 | 完成（核心域） | `docs/postiz-acceptance.cn.md` |

## 2. 复用了什么 / What We Reused

| 基础设施 | 用途 | 出处 |
| --- | --- | --- |
| `ctx.storageDomain`（`defineDomain`/`domainTable`/zod） | 发布库六表持久化 | `plugins/zhihu-ops/src/store/*` 判例 |
| `@veren/effects`（Effects.open/handle/enqueue/cancel/pending/kick + kvEffectStorage） | 持久计时器 + 跨重启续传 + Later 等待 | `plugins/task-center/src/service-pump.ts` 判例 |
| `ctx.apps.register` + `ctx.apps.pages` + page-registry 镜像 | 应用与页面注册 | `plugins/task-workbench/src/index.ts` |
| `ctx.taskCenter.send` | 发布成功/失败通知进收件箱 | `plugins/zhihu-ops/src/deliver.ts` |
| `@deepseek-ai/schemastery` | 插件 config（宽限窗/扫描周期/泵节拍） | 全仓惯例 |
| `@veren/test-support` 的 `mountAppHost` | 真实 Cordis 宿主装配测试（真 app/page 注册表 + 真 task center + 真 storage） | 5 个应用 spec 共用 |
| `@deepseek-ai/dsh-tools` 的 `defineTool` + 规范值输出 | 模型工具面 | `plugins/crawler/src/tools.ts` 判例 |
| bundle 形态（`dsh.bundle.patch` + `app-host-bundle` 依赖） | 一条 profile 层装好整栈 | `plugins/zhihu-ops-bundle`、`plugins/notebook-bundle` |

## 3. 包结构 / Package Layout

```
plugins/postiz/                 @veren/postiz      运行时代码
  src/domain/                   闭集词汇：errors/states/contract/inputs/time
  src/store/                    发布库（schema/rows/store）
  src/channel/                  适配器注册表 + mock 适配器
  src/authoring/                复核 validate / 落库 compose+submit
  src/scheduling/               时隙 slots / 排期 scheduler / 重复链 repeat / 作业登记 workflows / 时刻 when
  src/delivery/                 作业体 runner / 回执落定 settle-published / 分类 classify / 补偿 compensate / 工具 helpers
  src/notify/                   站内通知
  src/app.ts pages.ts page-*.tsx tools*.ts   应用面
  tests/                        7 个 spec、59 条用例（含真实宿主装配与端到端验收）
plugins/postiz-bundle/          @veren/postiz-bundle   仅配置的 profile 层
```

拆分依据：单文件 ≤300 行（当前最大 190）、单函数 ≤30 行、按职责聚合；
超过 ~20 源文件再谈拆包（当前 34 个源文件，但同属一个应用的单一职责域，
按 AGENTS「出现第二职责域才拆」保留单包）。

## 4. 关键设计转译（设计 → Veren 语义）

| 设计中的引擎概念 | Veren 落地 |
| --- | --- |
| 持久计时器（作业等待排期时刻） | `@veren/effects` 的 deliver 行（键=内容根 id，载荷带 stage）；未到点抛 `Later`，30s 粒度重跑 → 触发延迟 ≤60s |
| 作业替代登记（改期重建） | 先 `cancel` 再 `enqueue` 同一键；同一根永远至多一条等待行 |
| 心跳区分"从未开始/已开始未知" | 投递前先写 attempts 行的 `running`（心跳）；崩溃恢复时 running 行存在 = 结果未知，不再重投 |
| 补偿扫描（每小时两类偏差） | `sweep()`：已到点且无等待作业的 QUEUE 根补登记；只做加法 |
| 通知 | `ctx.taskCenter.send` 收件箱 + 任务目标指向详情页 |
| 重复链 | 成功发布后 `advanceRepeat` 登记下一次发生（等待=间隔−耗时），独立作业键 `rootId#rN` |
| 结果未确认 | `PENDING_UNRESOLVED` / `UNCONFIRMED_OUTCOME` 落 ERROR，文案禁止直接重发 |

## 5. 下一轮工作 / Next Round

1. **真实节点验证（必做）**：打包 `@veren/postiz` + `@veren/postiz-bundle` 的 tarball（
   `workspace:^` 在路径安装解析失败，须走 tarball + 依赖重写），装进稳定测试节点
   `deepseek\.dsh` 的 web profile，起 `dsh web --port 3080` 后按「真机验证清单」逐条走查：
   应用出现在目录、`/apps/postiz/calendar` 会话挂上七个 `postiz__*` 工具、提交→到点→回执全链。
2. **客户端 UI（postiz-ui）**：设计第 19–23 章（界面规范/基础/复合/业务/页面组件）需要
   Web GUI 侧实现——日历视图、四态、键盘可达、最长语言布局、减少动效。照 `notebook-ui`
   三件套（slots 注册 + Typert Remote + locale/主题 token）。
3. **渠道授权与令牌治理（channel 模块补完，C1–C7/SY8）**：真实 OAuth 适配器契约、
   一次性状态、令牌续期循环、`REFRESH_NEEDED` 前置通知。
4. **外围模块**：billing 配额（SY14）、webhook（SY19）、公开接口（SY18）、邮件通道（SY21）、
   media 治理（SY20 的存储侧）、analytics。
5. **市场发布**：`market/sources.txt` 加 `@veren/postiz-bundle`（已验证：registry 未发布时
   生成器报 404，必须先按版本规范 bump + publish）。
