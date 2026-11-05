---
title: 运营台
description: 聚合指标、统一列表协议、内容与成员管理、审计日志。
sidebar:
  order: 12
lastUpdated: 2026-11-05
---

## 1. Responsibility

console 负责把分散在各模块的管理能力组织成运营者可用的一组页面与接口，并提供统一的列表分页协议与操作留痕；它不实现第二套业务规则，所有写操作都落到对应模块的服务入口。**外围域：** 不影响前台主链，但决定治理是否可执行。

与相邻模块的分界：access 决定谁能做什么；console 只做入口与视图；内容状态变更仍由 publish 与 discuss 完成；成员处置由 trust 发起。

## 2. Features

| 能力 | 业务规则 |
| --- | --- |
| 概览 | 成员总数、话题总数、文章总数、今日新增成员与今日新增话题；待办为待审核话题、待审核文章、待处理举报、失败邮件数；最近话题与最近成员各若干 |
| 列表协议 | 管理列表统一走表单提交的页式分页：页码、每页条数、筛选条件；返回结果与分页信息 |
| 内容管理 | 话题与文章的列表、详情、编辑、审核、删除与恢复、推荐与置顶、问答状态改判 |
| 成员管理 | 列表、创建、编辑、禁言与解除、重置密码、修改自己的密码 |
| 组织与权限 | 角色增删改查与排序、角色权限分配、权限树读取 |
| 成长配置 | 任务、徽章、等级、成员徽章、经验流水、任务流水 |
| 站点配置 | 配置读取与保存、字典类型与字典项、友链、违禁词、分类（节点） |
| 内容资产 | 举报列表与处置、邮件日志、操作日志、搜索重建、站点地图生成 |
| 审计 | 关键写操作记录操作者、动作、数据类别与编号、描述、IP 与来源页 |

## 3. Contract

```ts
interface PageQuery {
  page: number;                    // 从 1 开始
  limit: number;                   // 默认 20，上限 100
  filters: Record<string, string | number | boolean>;
  sort?: string;
}

interface PageResult<T> {
  results: T[];
  page: { page: number; limit: number; total: number };
}

interface OverviewMetrics {
  metrics: { totalUsers: number; totalTopics: number; totalArticles: number; todayUsers: number; todayTopics: number };
  pending: { pendingTopics: number; pendingArticles: number; pendingReports: number; failedEmails: number };
  recent: { topics: RecentItem[]; users: RecentItem[] };
}

abstract class ConsoleApi {
  abstract overview(): Promise<OverviewMetrics>;
  abstract list<T>(resource: string, query: PageQuery): Promise<PageResult<T>>;
  abstract detail<T>(resource: string, id: string): Promise<T>;
  abstract mutate(resource: string, action: string, payload: Record<string, unknown>): Promise<void>;
}
```

错误约定：未登录返回 1，无权限返回 2；目标不存在返回领域错误；批量操作必须逐项报告结果，不允许静默跳过失败项。

## 4. Flow

以下伪代码说明管理列表与一次审核如何共用同一条规则入口。

```ts
async function list<T>(api: ConsoleApi, resource: string, query: PageQuery): Promise<PageResult<T>> {
  const code = permissionOf(resource, "view");
  assertPermission(currentOperator(), code);
  const normalized = { page: Math.max(1, query.page), limit: Math.min(100, Math.max(1, query.limit)) };
  return api.list(resource, { ...query, ...normalized });
}

async function auditTopic(topicId: string, verdict: "pass" | "reject"): Promise<void> {
  const operator = currentOperator();
  assertPermission(operator, "dashboard.topic.audit");
  const topic = await topics.get(topicId);
  if (!topic) throw domainError("TOPIC_NOT_FOUND");
  if (topic.status === "published" && verdict === "pass") return;   // 幂等
  if (verdict === "pass") await publish.audit(topicId);             // 复用发布模块的状态迁移
  else await publish.remove(operator.id, topicId);
  await audit.write(operator.id, verdict === "pass" ? "audit.pass" : "audit.reject", "topic", topicId, "");
}
```

失败分支：越权直接拒绝；目标不存在返回错误；审核已通过的内容再次通过为无操作；审核失败不写审计；批量禁言时逐项返回失败原因。

## 5. Key Decisions

1. **运营台不复制业务规则**：审核调用发布模块的状态迁移，而不是直接改状态字段。违反后果是两套规则漂移。
2. **列表协议统一**：所有管理列表同一套分页与筛选语义。违反后果是前端为每个页面写一套适配。
3. **关键写操作必须留痕**：删内容、封成员、改配置。违反后果是无法追责。
4. **概览只读聚合**：指标来自各模块的计数查询，不额外维护统计表。违反后果是统计与事实不一致。

## 6. Acceptance

| 编号 | 前置 | 操作 | 预期 |
| --- | --- | --- | --- |
| OP-1 | 管理员登录 | 打开概览 | 返回五项指标、四项待办、最近内容与成员 |
| OP-2 | 无审核权限的管理员 | 调用审核接口 | 返回 2，内容状态不变 |
| OP-3 | 待审核话题 | 审核通过 | 内容进入公开面，发帖数补计，审计新增一条 |
| OP-4 | 已通过的话题 | 再次审核通过 | 无副作用，不重复计数 |
| OP-5 | 管理员 | 禁言某成员 7 天 | 成员写入被拒，审计记录理由 |
| OP-6 | 管理员 | 列表请求 limit 超过上限 | 被截断为上限值，返回分页信息正确 |
