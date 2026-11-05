---
title: 发布
description: 话题与文章内容事实的建立、编辑、删除与归属。
sidebar:
  order: 2
lastUpdated: 2026-11-05
---

## 1. Responsibility

publish 负责把一次发布请求变成一条有归属、可检索、可治理的内容事实，并维护它的节点、标签、投票与附件绑定；它不决定内容是否合规（调用 trust），也不负责通知订阅者与发放奖励（只发出事件）。**核心域。**

与相邻模块的分界：trust 只返回准入判定，不改写正文；discuss 只追加评论与采纳，不改写内容字段；discover 只消费「内容已成立 / 已删除」的结果重建索引。

## 2. Features

| 能力 | 业务规则 | 协作对象 |
| --- | --- | --- |
| 发布讨论帖 | 需要标题（≤128 字符）与正文；可带标签、图片、投票、回复可见内容与附件；模块开关关闭时拒绝 | trust、media、config |
| 发布动态 | 只需要正文；不支持标题、投票、悬赏与附件；内容类型固定为纯文本 | config（模块开关） |
| 发布问答 | 需要标题与正文；可设置悬赏积分；忽略并丢弃回复可见内容与投票；仅问答类节点可承接 | trust、growth、config |
| 节点归属 | 未指定节点时取默认节点；节点必须存在、状态正常，且节点类型必须支持该内容类型 | config |
| 标签 | 发布时按名称取或建；编辑时全量替换关联 | discover（索引）、运营台 |
| 投票 | 仅讨论帖；标题 ≤128、选项 2–20 个、单选项 ≤256 字符、截止时间必须在未来；单选强制票数为 1 | discuss（投票读取与投递） |
| 附件绑定 | 仅讨论帖；需附件功能已开启且不超过上限；附件必须存在、属于当前成员、且未绑定其他内容；绑定在同一事务内完成 | media、config |
| 审核判定 | 全局审核开关、标题或正文命中违禁词、频控要求审核，任一命中即进入待审核 | trust |
| 悬赏扣减 | 问答悬赏在发布事务内从题主积分扣除并写流水；余额不足直接拒绝 | growth |
| 编辑 | 仅作者或站长；全量替换标签与附件；不允许修改内容类型 | media |
| 删除 | 仅作者或具备删除权限的管理员；软删除并同步软删除标签关联与附件；未采纳的问答退还悬赏 | trust、growth、engage |
| 审核通过 | 待审核内容置为已发布，并补计发帖数、补写索引 | console |
| 置顶与推荐 | 管理员操作；置顶带时间戳用于排序；推荐进入推荐流 | discover |
| 列表读取 | 游标分页；按节点、标签、成员、关注、问答状态与排序方式筛选；只返回已发布内容 | — |

## 3. Contract

```ts
interface PublishTopicInput {
  actorId: MemberId;                       // 来自会话，不接受请求体
  type: "discussion" | "tweet" | "qa";
  categoryId: number;                      // 0 表示使用默认节点
  title?: string;                          // 讨论与问答必填
  content: string;
  contentType: "markdown" | "html" | "text";
  hideContent?: string;                    // 仅讨论帖
  tags: string[];
  images: ImageRef[];
  vote?: VoteDraft;                        // 仅讨论帖
  bountyScore?: number;                    // 仅问答帖
  attachmentIds: string[];                 // 仅讨论帖
  captcha?: CaptchaProof;                  // 发帖验证码开启时必填
  requestMeta: RequestMeta;                // ip 与 userAgent 由服务端填充
}

interface VoteDraft {
  type: "single" | "multiple";
  title: string;
  expiredAt: number;
  voteNum: number;                         // 多选时的可投票数
  options: { content: string }[];
}

interface ImageRef { url: string }

interface RequestMeta { ip: string; userAgent: string }

interface PublishOutcome {
  topicId: string;
  status: "published" | "pendingReview";
}

interface EditTopicInput {
  actorId: MemberId;
  topicId: string;
  categoryId: number;
  title: string;
  content: string;
  hideContent?: string;
  tags: string[];
  attachmentIds: string[];                 // 全量替换
}

abstract class ContentPublisher {
  abstract publishTopic(input: PublishTopicInput): Promise<PublishOutcome>;
  abstract editTopic(input: EditTopicInput): Promise<void>;
  abstract removeTopic(actorId: MemberId, topicId: string): Promise<void>;
  abstract publishArticle(input: PublishArticleInput): Promise<PublishOutcome>;
}
```

错误约定：参数与业务校验失败抛领域错误（通用码加本地化文案）；未登录、禁言、禁用、观察期、邮箱未验证沿用固定码；事务失败抛出后整体回滚，不留半条内容。

## 4. Flow

以下伪代码用于说明一次发布从校验到落库再到副作用的分支与顺序。

```ts
async function publishTopic(p: ContentPublisher, input: PublishTopicInput): Promise<PublishOutcome> {
  assertWritable(principalOf(input.actorId));          // 未登录 / 禁言 / 观察期
  assertModuleEnabled(input.type);                     // 模块开关
  assertShape(input);                                  // 标题长度、正文非空、类型支持的字段
  const category = await categories.get(input.categoryId || defaultCategoryId());
  if (!category || category.status !== "active") throw domainError("CATEGORY_NOT_FOUND");
  if (!category.supports(input.type)) throw domainError("CATEGORY_TYPE_MISMATCH");

  if (input.type === "qa") {
    input.hideContent = "";                            // 问答忽略回复可见
    input.vote = null;                                 // 问答忽略投票
    assertBountyRange(input.bountyScore);              // 上下限与必填
    if (input.bountyScore > 0 && scoreOf(input.actorId) < input.bountyScore) {
      throw domainError("INSUFFICIENT_SCORE");
    }
  }
  if (input.type === "discussion") assertVoteDraft(input.vote);
  if (input.attachmentIds.length > 0) {
    assertAttachmentPolicy(input.attachmentIds);       // 开关、数量上限
  }

  const admission = await trust.evaluatePublish({
    actorId: input.actorId,
    contentType: "topic",
    title: input.title,
    content: input.content,
    captcha: input.captcha,
    meta: input.requestMeta,
  });                                                  // 拒绝或者标记待审核

  const topicId = await tx(async (scope) => {
    const status = admission.review ? "pendingReview" : "published";
    const topic = await scope.topics.insert({ ...input, status });
    if (input.vote) await scope.votes.createForTopic(topic.id, input.actorId, input.vote);
    await scope.tags.attach(topic.id, input.tags);
    if (status === "published") await scope.members.incrTopicCount(input.actorId);
    if (input.attachmentIds.length > 0) {
      await scope.attachments.bindOwned(topic.id, input.actorId, input.attachmentIds); // 校验归属，已绑定则拒绝
    }
    if (input.type === "qa" && input.bountyScore > 0) {
      await scope.scores.add(input.actorId, -input.bountyScore, "qa.bounty", topic.id);
    }
    return topic.id;
  });

  await discover.upsertTopicIndex(topicId);            // 提交后执行；失败仅记录
  await events.emit("topic.created", { memberId: input.actorId, topicId, type: input.type });
  return { topicId, status: admission.review ? "pendingReview" : "published" };
}
```

删除路径的关键顺序：先判定动作权限，再在同一事务里退还悬赏（仅问答且未采纳）、软删除内容与关联、扣减发帖数（仅此前已发布才扣减），提交后再删除索引并发出删除事件。任何一步失败都整体回滚。

非法与失败分支：节点类型与内容类型不匹配拒绝；悬赏超出上下限或余额不足拒绝；附件不属于本人或已绑定其他内容拒绝；事务内任一写入失败回滚并返回失败；副作用失败不回滚内容，靠重建补齐。

幂等与恢复：编辑与附件绑定采用全量替换，天然可重复执行；删除是幂等的（重复删除不改变结果）；发布本身没有请求级幂等键，重复提交依靠频控与验证码抑制，属于已知限制（见 [校验记录](../review/#1-assumptions-and-open-questions)）。

## 5. Key Decisions

1. **准入判定先于写入**：治理不通过就不产生任何行。违反后果是脏数据与审核队列污染。
2. **待审核不是「发布后再隐藏」**：状态从写入时就是待审核，列表、索引、计数一律不包含它，审核通过时补计。违反后果是内容提前曝光与计数漂移。
3. **同一事务内不做外部调用**：索引、事件、通知全部后置。违反后果是长事务与不可回滚的外部副作用。
4. **悬赏与内容同事务**：扣分失败则不发布，避免「有悬赏标记却没有扣分」。违反后果是积分凭空增发。
5. **附件归属在事务内校验**：防止把他人附件挂到自己帖子上。违反后果是越权引用与计费纠纷。
6. **删除保留软状态**：删除不物理移除，便于恢复、审计与索引重建。违反后果是误删不可挽回。

## 6. Acceptance

| 编号 | 前置 | 操作 | 预期 |
| --- | --- | --- | --- |
| PB-1 | 已登录、模块开启、节点正常 | 发布讨论帖（标题、正文、标签、图片） | 返回话题编号，列表可见，索引与事件均触发 |
| PB-2 | 节点为问答类 | 用讨论类型发布到该节点 | 拒绝并返回节点类型不匹配，不写库 |
| PB-3 | 成员积分低于悬赏 | 发布带悬赏的问答 | 拒绝并返回积分不足，无话题、无扣分流水 |
| PB-4 | 标题命中违禁词 | 发布讨论帖 | 落库为待审核：列表不可见、不计发帖数、不入索引 |
| PB-5 | 待审核内容 | 管理员审核通过 | 状态转为已发布，发帖数补计，索引补写 |
| PB-6 | 帖子带有他人附件编号 | 发布帖子 | 整笔回滚，附件归属不变 |
| PB-7 | 问答未采纳且带悬赏 | 作者删除该问答 | 悬赏退回并写退回流水，关联与计数同步回收 |
| PB-8 | 同一帖子 | 连续调用两次删除 | 第二次无副作用，结果一致（幂等） |
| PB-9 | 已发布帖子 | 作者编辑标题、正文、标签与附件 | 字段全量替换，标签与附件按新集合生效 |
| PB-10 | 已登录但处于观察期 | 发布内容 | 返回 1003，不写库 |
