# 插件经济后续收尾：冻结的接口契约

> 本文件冻结第七轮收尾的跨包契约，避免 character / runner / domain / ui 各自发明形状。所有实现以本文件为准；
> 改契约必须先改这里并在实现日志记录。语言：实现与注释双语，文档中文为主。

## 一、版本快照（对应需求一）

### 1.1 domain 类型（`packages/game-domain/src/plugin-snapshot.ts`，新文件）

```ts
export interface PackageFileFact { readonly path: string; readonly sha256: string; readonly bytes: number }
export interface PackageSnapshot {
  readonly offerName: string; readonly version: string
  readonly contentHash: string          // sha256 over sorted `${path}\0${sha256}\n`
  readonly entryLocator: string         // 绝对文件路径（宿主文件系统），指向入口模块
  readonly rootDir: string              // 快照副本的根目录（绝对路径）
  readonly files: readonly PackageFileFact[]
  readonly dependencies: Readonly<Record<string, string>>   // package.json dependencies+peerDependencies
  readonly capturedAt: number
}
export function contentHashOf(files: readonly PackageFileFact[]): string
export function snapshotMatches(snapshot: PackageSnapshot, files: readonly PackageFileFact[]): boolean
```

### 1.2 character 存储与抓取

- 新表 `game_plugin_snapshot`（`entities/plugin-commerce.ts`）：`offer_name`、`version`、`content_hash`、`entry_locator`、`root_dir`、`files_json`、`deps_json`、`captured_by`、`create_time`；唯一键 `(offer_name, version)`；写入后不可更新（重复抓取同 hash 幂等返回，不同 hash 拒绝 `GAME_CONFLICT`）。
- 配置 `snapshotDir` 默认 `<dirname(databaseFile)>/plugin-snapshots`。
- 抓取来源：宿主 profile 目录（character 服务用插件上下文基址），`createRequire(<profile>/package.json).resolve(<pkg>/package.json)`；包名/版本必须与要保存的版本一致，文件集合 = `package.json` + `dist/**`/`lib/**`（存在时）；拷贝到 `<snapshotDir>/<offer>/<version>/`，逐文件 sha256，写表，返回 `PackageSnapshot`。
- 新错误码：`GAME_SNAPSHOT_UNAVAILABLE`（包在当前宿主不可解析/版本不符）、`GAME_SNAPSHOT_CONFLICT`（同版本内容变化）。
- 发布版本（`publishVersion`）必须同时抓取快照；抓取失败 → 发布失败（不生成不可运行的已售版本）。
- 对外端口（runner 消费）：`GameCharacterService.plugins.ensureSnapshot(offer, version)` → `PackageSnapshot`；`snapshotOf(offer, version)` → `PackageSnapshot | undefined`；`snapshotsOf(offer)` → 列表（工作台展示哈希）。

### 1.3 runner 装配

- `requireInstalled` 改为：先 `ensureSnapshot(licensed)`；存在快照 → 从 `entryLocator`（file URL）import，校验文件哈希与快照一致，再校验模块导出 `metadata.version`（若声明且不等于授权版本 → 卸载并以 `PLUGIN_VERSION_MISMATCH` 拒绝）；不存在快照且宿主当前版本 ≠ 授权版本 → `PLUGIN_VERSION_UNAVAILABLE`，details `{licensed, hostVersion, upgradeAvailable:'true'}`。
- 禁止对已授权包使用裸说明符 import（必须用快照 `entryLocator`）。
- 新事实 `run.pluginSnapshot`：`{packageName, version, contentHash, entryLocator, verified:true}`。
- 同一 agent 作用域内不得出现同包两个版本：装配前记录作用域已有工具/插件，安装后若检测到同一包另一版本已由本作用域装配则拒绝 `PLUGIN_VERSION_CONFLICT`。

## 二、反馈归属（对应需求二）

### 2.1 character 读取内核事实的端口

```ts
export interface RunFactPort {
  run(runId: string): Promise<{ readonly goalId: string; readonly state: string } | undefined>
  goalCreatedBy(goalId: string): Promise<string | undefined>
  lastFact(runId: string, kind: string): Promise<Readonly<Record<string, unknown>> | undefined>
}
```

- character 服务可选注入 `ctx.gameKernel`，用其 `run/goal/lastFact` 实现该端口；未接线时反馈上报 503 `GAME_TRIAL_UNAVAILABLE`（fail loud，不可绕过）。
- 归属校验（`reportCore`，事务内）：
  1. `run` 必须存在 → 否则 `GAME_NOT_FOUND`；
  2. `goalCreatedBy(run.goalId) === reporter` → 否则 `GAME_NOT_OWNER`；
  3. `run.pluginRun` 存在时：`personId===reporter`、`offerName===反馈商品`、`version===反馈版本`；
  4. 否则 `run.pluginScope` 的 `installed[]` 必须含 `{packageName: 商品, version: 版本}` → 否则 `GAME_INVALID_INPUT`；
  5. 任何不一致 → `GAME_INVALID_INPUT` 带 `{runId, expected, actual}` 字段。
- 私有反馈读取：`GET /feedback/:id` 仅 reporter / 该商品已认证作者 / operator（`canActForAny`）；其他 403 `GAME_NOT_OWNER`。
- 公开：创建时 `public:true` 或 `POST /feedback/:id/share`（仅 reporter，幂等）→ `visibility='public'`；公开视图不含 `runId/trialId/工作区/日志`；私有不行。
- 新增拒绝测试：无关 run、他人 run、错误版本、伪造 `run.pluginScope`（内核写入不匹配事实）全部拒绝。

## 三、反馈-案例绑定（对应需求三）

- `game_test_case` 增加 `assertions_json`（见四）与 `manual`（0/1）列；`feedback_id` 保留；唯一索引 `(feedback_id, version)`（`feedback_id=''` 不参与）。
- `resolve` 必须找到：`feedback_id = 该反馈` 且 `status='pass'` 且 `offer_name` 一致 且 `version >= feedback.version`（SemVer）的案例；写入 `game_feedback.fixed_version = 案例版本`；找不到 → `GAME_CONFLICT`，details `{feedbackId, neededVersion: feedback.version}`。
- `close` 只写 `closed`/resolution 文本，绝不写 `resolved`，不写 `fixed_version`。
- 案例运行固定使用**案例自己的版本**（需要该版本快照），不再因 current_version 前进而改写案例版本；新版本修复 = 新案例（同 `feedback_id`、新 `version`），旧案例结论不可变。
- 测试：其他反馈有 pass 但当前反馈无案例 → 拒绝；同案例不能给第二个反馈证明；close ≠ resolved；旧案例 pass 后新建新版本案例并 resolve 记录 fixed_version。

## 四、测试案例可执行断言（对应需求四）

```ts
export type AssertionExpect = { readonly contains?: string; readonly equals?: string; readonly regex?: string }
export type TestCaseAssertion =
  | { readonly kind: 'tool-result'; readonly tool: string; readonly args: Readonly<Record<string, string | number | boolean>>; readonly expect: AssertionExpect }
  | { readonly kind: 'file'; readonly path: string; readonly absent?: boolean; readonly expect?: AssertionExpect }
  | { readonly kind: 'host-fact'; readonly fact: string; readonly field: string; readonly expect: AssertionExpect }
export function parseAssertions(value: unknown): readonly TestCaseAssertion[]
export function evaluateExpect(observed: string, expect: AssertionExpect): boolean
```

- 创建案例时 `assertions` 必填（至少一条合法断言）；不合法 → `GAME_INVALID_INPUT`；未提供 → 案例落 `status='needs-review'`、`manual=1`，不可启动运行、不可用于 resolve（人工复核出口）。
- runner 执行（agent 作用域仍存活时，session 终局后、卸载前）：
  - `tool-result`：`ctx.tools.execute({callId, name, arguments, signal})` 真实调用，取结果文本与 `expect` 比较；
  - `file`：在受限工作区内读取，按 expect/absent 判定；
  - `host-fact`：`kernel.lastFact(runId, fact)[field]` 比较。
- 判定：run 必须 `completed` 且笔记验收通过 且**全部断言通过** → `pass`；任一失败 → `fail`（证据逐条写入 `actual.evidence`）；无断言 → `needs-review`。
- 保留现有真实运行桥、终局回写、outcome 形状；新增 outcome `status:'needs-review'`。

## 五、试用席位（对应需求五）

- `EconomyBridge`：`seats: Map<runId, Seat>` + `seatIndex: Map<personId, Set<runId>>`；`trialSeatOf(personId)` 仅在按 run 取不到时用于兼容，主路径改为 `seatOfRun(runId)`。
- `planner` 拿到的 `PlannerInput` 含 runId → 快照按 runId 对应的 seat 优先，其次已购授权。
- 恢复：启动/恢复扫描非终局 run 的 `run.pluginRun` 事实重建 seats（kind/person/offer/version/limits/workspace/runKey）。
- 终局只按 runId 释放；同人并发两个试用各自计划不串号；重启后仍按原 seat 装配。
- 测试：同人两并发试用、终局只释放一个、重启恢复三组。

## 六、工作室共享授权（对应需求六）

- 新表 `game_studio_license`：`id`、`studio_id`、`offer_name`、`version`、`source_license_id`、`granted_by`、`status`（active/revoked）、`create_time`、`update_time`；唯一 `(studio_id, offer_name, version)`。
- 共享：`POST /studios/:id/licenses`，body `{offer, version}`；actor 必须是该版本有效个人授权的所有者，且是该工作室成员（任意角色）或所有者；幂等（重复返回同一行；已 revoked 重新共享 → 409 或重新激活？以 409 `GAME_CONFLICT` + 提示先撤销为准）。
- 撤销：`POST /studios/:id/licenses/:grantId/revoke`，actor 为授权所有者（`granted_by`）或工作室所有者；幂等；只改 status，历史保留。
- 列表：`GET /studios/:id/licenses`（成员可读，含 status/time）。
- 生效：`licensesOf(personId)` 结果追加其**当前所属工作室**的 active grants（带 `sharedFrom:{studioId, grantId, sourceLicenseId}`），供 runner 装配；成员离开/撤销后新运行不再包含，历史运行事实不变。
- 成员离开：`POST /studios/:id/leave`（本人）或所有者移除成员，离开后共享授权立即对新运行失效。
- 审计：分享/撤销/离开都写 journal（business key 幂等）与 `game_studio_license` 行；测试覆盖幂等与撤销后新运行无授权、历史 run.pluginScope 不变。
- 若最终决定不实现：删除 `StudioCapabilitySchema` 遗留表/字段与文档中的共享承诺，不留假入口。**当前按实现走（docs 明确工作室共享插件授权）。**

## 七、UI key（对应需求七）

- 授权列表 key = `licenseId`（缺失时 `personId:offerName:version`）；版本/反馈/案例/订单列表 key 必须稳定：`version`、`feedback id`、`testcase id`、`order id`。
- 不以数组下标、不以重复版本标签做 key。
- 补测试：升级后多版本授权、重复购买幂等返回、同一 offer 多版本 → 无 React duplicate key 警告（jsdom console.error 断言）。

## 八、验收顺序

1. domain 契约（本文件类型）→ 2. character：快照存储/抓取 + 反馈归属 + 案例绑定 + 断言存储 + 工作室共享 → 3. runner：快照装配 + 断言执行 + 席位按 runId → 4. UI key → 5. 真机：0.1.0 购买→宿主升 0.2.0→旧授权跑 v1/新授权跑 v2；伪造 run 拒绝；案例断言真实通过/失败；并发试用+重启；工作室共享/撤销；浏览器无 key 警告。
