# Postiz 应用：验收证据

> 对照目标：`deepseek/gitroomhq/postiz-app/design/acceptance.md`（SY1–SY22）与四个
> 核心域自己的验收表（A1–A6、S1–S6、D1–D8、C1–C7）。
> 实现：`plugins/postiz`（`@veren/postiz`）+ `plugins/postiz-bundle`。
> 最近一次运行：2026-11-06，52 条单测/验收 spec 全绿。

## 已自动验证（spec 证据）

| 项 | 断言内容 | spec |
| --- | --- | --- |
| SY1 | 两渠道排期发布：一个内容组两条根，时刻前均为 QUEUE，到点后都落 PUBLISHED 并带平台链接 | `tests/acceptance.spec.ts` › SY1 |
| SY3 | 用同组同内容项标识再提交：行数仍 2，内容就地更新 | `tests/acceptance.spec.ts` › SY3、`tests/authoring.spec.ts` |
| SY4 | 已发布根不带重发意图再提交抛 `ALREADY_PUBLISHED`，平台侧仍是 2 条 | `tests/acceptance.spec.ts` › SY4 |
| SY2 | 280 上限渠道提交 300 字只对该渠道返回 `TOO_LONG`，且一行不落库 | `tests/authoring.spec.ts` › validateInput |
| SY5 | 异步（`pendingSeconds`）投递轮询到完成，落 PUBLISHED 且只一次 | `tests/delivery.spec.ts` › async pending |
| SY6 | 注入超时落 `UNCONFIRMED_OUTCOME`，尝试账记 `unconfirmed`，再跑不重投 | `tests/delivery.spec.ts` › D4/D5 |
| SY7 | `REFRESH_NEEDED` 渠道落 ERROR `RECONNECT_REQUIRED` 且不调适配器；`DISABLED` 落 `CHANNEL_DISABLED` | `tests/delivery.spec.ts` › D2/D3 |
| SY10 | 丢掉等待作业后跑补偿扫描，只重登记已到点的根；随后发布且不新增内容行 | `tests/acceptance.spec.ts` › SY10 |
| SY11 | 别的组织的根一律 `POST_NOT_FOUND`（不泄露内容） | `tests/acceptance.spec.ts` › SY11/SY12 |
| SY13 | ERROR 根只改设置被拒，返回 `VALIDATION_FAILED` | `tests/authoring.spec.ts` |
| SY20 | 媒体规则不合规按渠道拒绝 `MEDIA_INVALID`（mock：超过 4 个媒体） | `tests/authoring.spec.ts`（复核链） |
| A1 | 逐渠道拒绝 `TOO_LONG`，句子带上限与当前字数 | `tests/authoring.spec.ts` |
| A3 | 就地更新路径保持行数、组标识与作业号 | `tests/authoring.spec.ts` |
| A4 | 已发布护栏；带 `republish: true` 的路径接受重新入队 | `tests/authoring.spec.ts` |
| S1 | 改期先终止旧作业，再以同一 `post_<rootId>` 作业号重建 | `tests/scheduling.spec.ts` |
| S2 | 已发布改期不带重发=`ALREADY_PUBLISHED`；ERROR 根可免费重排 | `tests/scheduling.spec.ts` |
| S3 | 当日时隙占满时，时隙建议推到次日首个时隙 | `tests/scheduling.spec.ts`、`tests/domain.spec.ts` |
| S4 | 重复等待 = `间隔 − 已耗时`，永不为负 | `tests/scheduling.spec.ts` |
| S5 | 整组移动保持一个组，每根各自重建一条作业 | `tests/scheduling.spec.ts` |
| S6 | 登记失败返回 `workflowStarted: false`，行保持 QUEUE | `tests/scheduling.spec.ts` |
| D1 | 到点发布、回执落库、一条成功通知 | `tests/delivery.spec.ts` |
| D2 | 渠道非 ACTIVE 时永不进适配器 | `tests/delivery.spec.ts` |
| D4 | 查询预算耗尽落 `PENDING_UNRESOLVED`，不重投 | `tests/delivery.spec.ts` |
| D7 | 转发链子项在主帖后作为回复发出，并等待自己的延迟 | `tests/delivery.spec.ts` |
| D8 | 补偿扫描只重登记「已到点且无等待作业」的根 | `tests/scheduling.spec.ts` › sweep |
| 组合包 | patch 只插应用一行、行能从自身依赖解析、框架只经 `app-host-bundle` 带入、成员无 bundle 声明 | `plugins/postiz-bundle/tests/bundle.spec.ts` |

## 尚未验证（及原因）

| 项 | 状态 | 原因 |
| --- | --- | --- |
| SY8 渠道重连恢复 | 未实现 | 尚无真实 OAuth 适配器；`REFRESH_NEEDED` 状态与阻断已就位，但重新授权流程没有适配器可驱动。 |
| SY9 三天重复链 | 部分验证 | 等待算法的每发生键已单测；跨天的活链需要真实时钟跑数天。 |
| SY12 切换主体 | 尚不适用 | 固定单组织（`main`），成员关系未接到主体。 |
| SY14 配额拒绝 | 未实现 | 订阅配额（billing）属于外围模块，本轮未建。 |
| SY15 页面四态 | 部分 | 页面如实渲染（空正文 + 首屏消息）；尚无浏览器走查。 |
| SY16/SY17/SY22 键盘、布局、降级动效 | 未验证 | 属 Web GUI 界面项；本轮交付 Host + prompt 页面，不含 client 插件。 |
| SY18 公开接口限流 | 未实现 | 设计里的 HTTP/公开接口层未建。 |
| SY19 Webhook 解耦 | 未实现 | Webhook 属外围模块，本轮未建。 |
| SY21 邮件通知可恢复 | 未实现 | 只接了站内任务中心通知。 |
| C1–C7 渠道授权 | 未实现 | channel 模块给出契约与 mock 适配器；OAuth、令牌续期、实例迁移未建。 |

## 如何复跑

```bash
pnpm --dir plugins/postiz test
pnpm --dir plugins/postiz typecheck
pnpm --dir plugins/postiz-bundle test
node scripts/check-plugin-manifests.mjs   # 插件清单门禁
node scripts/check-function-length.mjs    # 单函数 ≤30 行
```

## 对设计的有意偏离

- **工作流引擎用 `@veren/effects` + 2 秒 kick 节拍**，不是 Temporal。设计的硬约束
  全部保留：发布库是排期唯一事实、作业只带进度与计时器、改期先终止再重建、
  补偿扫描重建丢失的作业。
- **尝试账替代心跳。** 设计用「有心跳/无心跳」区分「从未开始」与「已开始但未知」；
  这里在平台调用前先写 `running` 尝试行，它也是唯一的防重投依据。
- **`GRACE_MS` 取配置默认值（5 分钟）**，因为设计未给该数值。
- **固定单组织 id**，直到成员关系接到主体。
