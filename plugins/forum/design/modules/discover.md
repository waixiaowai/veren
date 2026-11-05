---
title: 检索与发现
description: 全文索引、站点地图与导航资产。
sidebar:
  order: 9
lastUpdated: 2026-11-05
---

## 1. Responsibility

discover 负责让内容被找到：维护话题、文章与成员的全文索引，生成站点地图，并提供节点、标签与友链等导航数据；它不拥有内容事实。**外围域：** 索引与地图都是可重建的投影。

与相邻模块的分界：publish 与 discuss 在事务提交后触发索引更新；console 触发全量重建并查看进度；config 决定索引路径与站点地址。

## 2. Features

| 能力 | 业务规则 |
| --- | --- |
| 索引文档 | 话题、文章、成员三类文档；正文转纯文本后入库，标题与标签参与匹配 |
| 索引更新 | 发布、编辑、审核通过、采纳后异步更新；删除时异步移除；失败只记录日志 |
| 检索 | 按关键词检索，支持节点与时间范围过滤、游标分页；结果只含已发布内容 |
| 全量重建 | 后台可触发，按主键分批扫描；返回运行状态（运行中、开始时间、结束时间、错误） |
| 站点地图 | 分批生成分片与索引文件，上传到存储并返回可访问地址；每天定时生成一次，仅生产环境启用 |
| 站点地图入口 | 站点地图地址未配置时返回 404，已配置时重定向到存储地址 |
| 导航资产 | 一级与二级节点、按内容类型过滤的节点列表、标签列表与友链列表 |
| 友链排序 | 按排序号与编号升序；可分页或取前若干条用于首页 |

## 3. Contract

```ts
interface SearchQuery {
  keyword: string;
  categoryId?: number;
  timeRange?: number;              // 以天为单位的时间窗
  cursor?: string;
  limit?: number;                  // 默认 20，上限 50
}

interface SearchHit<T> { items: T[]; nextCursor: string; hasMore: boolean }

interface ReindexStatus {
  running: boolean;
  startedAt: number;
  finishedAt: number;
  error: string;
}

abstract class DiscoveryIndex {
  abstract searchTopics(query: SearchQuery): Promise<SearchHit<TopicSummary>>;
  abstract searchArticles(query: SearchQuery): Promise<SearchHit<ArticleSummary>>;
  abstract searchMembers(query: SearchQuery): Promise<SearchHit<MemberSummary>>;
  abstract upsert(kind: "topic" | "article" | "member", id: string): Promise<void>;
  abstract remove(kind: "topic" | "article" | "member", id: string): Promise<void>;
  abstract reindex(): Promise<ReindexStatus>;
}
```

错误约定：索引不可用时检索返回空结果并记录日志，不返回 5xx；重建进行中再次触发返回当前状态而不是重复启动。

## 4. Flow

以下伪代码说明一次内容变更如何进入索引，以及重建的并发保护。

```ts
async function afterTopicPublished(topicId: string): Promise<void> {
  try {
    const doc = await buildTopicDoc(topicId);          // 只读已发布内容
    if (!doc) { await index.remove("topic", topicId); return; }
    await index.upsert("topic", doc);
  } catch (error) {
    log.warn("index update failed", { topicId, error }); // 不回滚内容
  }
}

async function reindex(d: DiscoveryIndex): Promise<ReindexStatus> {
  if (state.running) return state;                     // 幂等：不重复启动
  state = { running: true, startedAt: now(), finishedAt: 0, error: "" };
  try {
    await d.rebuildAll();                              // 分批扫描，逐批写入
  } catch (error) {
    state.error = String(error);
  } finally {
    state.running = false;
    state.finishedAt = now();
  }
  return state;
}
```

失败分支：索引目录不存在时自动创建；单条文档构建失败跳过该条；重建中断后再次触发从头开始（重建本身幂等）。

## 5. Key Decisions

1. **索引可重建**：任何索引异常都以重建收场。违反后果是把索引当权威，故障后无法恢复。
2. **索引更新异步且不阻断写入**：违反后果是索引抖动导致发帖失败。
3. **只索引公开内容**：待审核与已删除内容不进入索引。违反后果是审核前内容被搜到。
4. **站点地图走存储而非应用内存**：生成结果可被 CDN 或静态服务直接托管。

## 6. Acceptance

| 编号 | 前置 | 操作 | 预期 |
| --- | --- | --- | --- |
| DC-1 | 已发布话题 | 用标题关键词检索 | 命中该话题，结果只含已发布内容 |
| DC-2 | 内容被删除 | 再次检索 | 结果不再包含该内容 |
| DC-3 | 索引为空 | 触发全量重建 | 重建完成后历史内容可被检索 |
| DC-4 | 重建进行中 | 再次触发 | 返回当前状态，不并发启动第二个任务 |
| DC-5 | 未生成地图 | 访问站点地图入口 | 返回 404 |
| DC-6 | 已生成地图 | 访问站点地图入口 | 重定向到可访问的地图地址 |
