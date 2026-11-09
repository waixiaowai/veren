---
title: 错误码
description: 游戏服务层 GAME_* 与 license 装配层 PLUGIN_* 的稳定错误码、HTTP 状态、可重试性与恢复动作。
sidebar:
  order: 16
  label: 错误码
draft: false
lastUpdated: 2026-11-08
---

## 1. Service Codes (`GAME_*`)

真实来源：`plugins/game-character/src/errors.ts`（`GameErrorCode` 与 `STATUS`）。所有失败响应含 `code`、人读 `message` 和受限机器字段，不泄漏他人余额、账号或内部堆栈。

| 错误码 | HTTP | 触发条件 | 可重试 | 用户恢复 |
| --- | --- | --- | --- | --- |
| `GAME_AUTH_REQUIRED` | 401 | 没有已认证会话 | 否 | 用宿主账号打开面板 |
| `GAME_NOT_FOUND` | 404 | 人物/商品/订单/反馈/试用不存在 | 否 | 刷新列表，确认对象仍在 |
| `GAME_INVALID_INPUT` | 400 | 必填字段缺失、类型错误、非正金额、缺 `requestId` | 否 | 补齐标记的字段 |
| `GAME_NOT_OWNER` | 403 | 操作别人的人物/商品/委托 | 否 | 以自己的身份操作 |
| `GAME_FORBIDDEN` | 403 | 越权或 role 不足（如非 operator 刷新） | 否 | 请求有权限的角色执行 |
| `GAME_CONFLICT` | 409 | 状态冲突、重复声明、已下架时的免费升级 | 否 | 刷新后按当前状态重试 |
| `GAME_ALREADY_SETTLED` | 409 | 结算重复 | 否 | 查看原结果，不重复提交 |
| `GAME_SETTLE_CONFLICT` | 409 | 并发结算冲突 | 否 | 刷新，取唯一终局 |
| `GAME_IDEMPOTENCY_MISMATCH` | 409 | 同一幂等键携带不同请求内容 | 否 | 换正确请求或新键 |
| `GAME_INSUFFICIENT_FUNDS` | 402 | 可用余额不足 | 否 | 降低价格/先取得收入 |
| `GAME_RULE_REFUSED` | 422 | 规则拒绝：商品不可公开、缺 pass 测试案例却 resolve 等 | 否 | 按问题清单补齐声明/测试 |
| `GAME_RESULT_UNVERIFIED` | 409 | 验收证据不足 | 否 | 提交可复核证据 |
| `GAME_NOT_INSTALLED` | 422 | 宿主未安装对应插件 | 否 | 安装后刷新观察 |
| `GAME_IDENTITY_UNAVAILABLE` | 503 | 宿主未组合 agent-person 服务 | 是 | 检查部署组合 |
| `GAME_PLAN_UNAVAILABLE` | 503 | 无 license 接缝或无授权快照，无法做计划 | 否（配置） | 组合插件经济或取得授权 |
| `GAME_TRIAL_UNAVAILABLE` | 503 | 未接真实运行端口，试用/测试案例不能启动 | 是（部署后） | 接运行器或稍后重试 |
| `GAME_SNAPSHOT_UNAVAILABLE` | 422 | 宿主解析不到该包/版本，或快照抓取-读取失败（发布因此失败） | 否 | 核对安装事实与版本后重新发布 |
| `GAME_SNAPSHOT_CONFLICT` | 409 | 同版本已存快照内容与本次抓取不一致 | 否 | 不改写旧快照；发新版本 |

## 2. Assembly Codes (`PLUGIN_*`)

真实来源：`plugins/game-runner/src/license-codes.ts`（`PluginScopeCode`）。这些是 **Run 装配**的稳定拒绝码，记录在运行事实与诊断里，不是 HTTP 状态码。

| 错误码 | 触发条件 | 恢复 |
| --- | --- | --- |
| `PLUGIN_NOT_INSTALLED` | 宿主没有该授权包的安装事实 | 安装插件并刷新观察 |
| `PLUGIN_NOT_LICENSED` | 该版本不在人物授权内 | 购买/升级到目标版本 |
| `PLUGIN_VERSION_INCOMPATIBLE` | 插件声明的 DSH 兼容范围与宿主不符 | 换兼容版本或升级宿主 |
| `PLUGIN_VERSION_UNAVAILABLE` | 该确切版本没有已发布快照（旧库 0.1.0/0.2.0），或快照读取/抓取失败 | 升级到有快照的新版本；`details.upgradeAvailable='true'` |
| `PLUGIN_VERSION_MISMATCH` | 快照字节哈希或模块 `metadata.version` 与授权版本不符 | 不装配；核对快照/发布内容 |
| `PLUGIN_VERSION_CONFLICT` | 同版本内容变化，或同一包的两个版本被同时装进一个作用域 | 拒绝装配；重新发布或清理冲突 |
| `PLUGIN_PERMISSION_DENIED` | 声明的权限/试用白名单不允许（含试用在工作区外运行） | 缩小权限或换授权版本 |
| `PLUGIN_TOOL_NOT_REGISTERED` | 装配后枚举不到声明的工具 | 修插件声明或安装；不伪造成功 |

装配失败**逆序清理**已装内容；Run 完成/失败/停止/卸载都释放装配。失败码进入结构化失败详情，不吞掉。

## 3. Semantics

- **可重试**只表示能以同一 `requestId` 再次请求，不代表换键重试；换键可能产生第二次业务效果。
- 错误码是闭集并用于测试与界面分支；不得临时加字符串错误码。
- 审核/发布类拒绝（`GAME_RULE_REFUSED`）必须带可读问题清单，让作者能逐条修复。
- 前端只展示服务端 `message`/问题清单，不自造原因；未知异常收敛为客户端通用失败提示并保留重试入口。
- 旧装备经济的 `ECON_*` 码随旧应用删除（`plugins/economy*`/`packages/economy-store`），不属于本方案。
