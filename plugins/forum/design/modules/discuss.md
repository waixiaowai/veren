---
title: 讨论与问答
description: 评论、二级回复、问答采纳与悬赏结算、话题投票。
sidebar:
  order: 3
lastUpdated: 2026-11-05
---

## 1. Responsibility

discuss 负责在已成立的内容上追加讨论，并把问答的「采纳」转换为一次不可重复的结算；它不改写内容正文，也不决定内容是否可见（前者属于 publish，后者属于 trust）。**核心域。**

与相邻模块的分界：评论的准入由 trust 判定，discuss 只负责落库与计数；悬赏的记账动作由 growth 提供，discuss 决定「何时记」；通知由 discuss 发出事件后由 notify 生成，discuss 不拼装邮件。

## 2. Features

| 能力 | 业务规则 | 协作对象 |
| --- | --- | --- |
| 发表评论 | 目标可为话题、文章或另一条评论（二级回复）；正文必填、按纯文本存储；可带图片与引用 | trust、engage（点赞） |
| 评论计数 | 评论话题时更新话题的最后回复时间、最后回复人与评论数；回复评论时更新父评论的回复数 | publish |
| 评论列表 | 一级评论按主键倒序游标分页；首屏若存在已采纳答案，则为它保留一个位置并置顶 | — |
| 回复列表 | 二级评论按主键正序游标分页，避免长楼中楼打乱顺序 | — |
| 删除评论 | 作者本人可删；拥有评论删除权限的管理员可删任意评论；删除为软删除并可回滚计数 | access、console |
| 采纳答案 | 仅问答帖题主或管理员；评论必须属于该话题且状态正常；采纳后话题置为已解决、记录采纳评论与解决时间 | growth、notify |
| 悬赏结算 | 采纳时若存在悬赏且答主不是题主，向答主发放悬赏并写积分流水，来源为「问答悬赏」 | growth |
| 取消采纳 | 题主或管理员可取消，话题回到未解决；设计上必须冲正已发放的悬赏 | growth |
| 强制改判 | 管理员可直接把问答置为已解决或未解决，用于纠错 | console |
| 投票投递 | 仅单选与多选；截止后拒绝；单选取一项、多选不超过可投数；每人每投票仅一次 | — |
| 投票结果 | 返回选项、票数、占比、是否已投与已选项；过期由截止时间推导，不落状态 | — |

## 3. Contract

```ts
interface CreateCommentInput {
  actorId: MemberId;
  entityType: "topic" | "article" | "comment";
  entityId: string;                        // 对外编号，服务端解码为内部主键
  content: string;
  images: ImageRef[];
  quoteId?: number;
  requestMeta: RequestMeta;
}

interface CommentView {
  id: number;
  author: MemberSummary;
  entityType: string;
  entityId: number;
  content: string;
  images: ImageRef[];
  quoteId: number;
  likeCount: number;
  replyCount: number;
  createTime: number;
  accepted: boolean;                       // 是否为该话题的采纳答案
}

interface AcceptAnswerInput {
  actorId: MemberId;
  topicId: string;
  commentId: number;
}

interface VoteCastInput {
  actorId: MemberId;
  voteId: number;
  optionIds: number[];
}

interface VoteResult {
  voteId: number;
  type: "single" | "multiple";
  expired: boolean;
  voted: boolean;
  optionIds: number[];
  options: { id: number; content: string; voteCount: number; percent: number }[];
}

abstract class Discussion {
  abstract comment(input: CreateCommentInput): Promise<CommentView>;
  abstract acceptAnswer(input: AcceptAnswerInput): Promise<void>;
  abstract revokeAccept(input: AcceptAnswerInput): Promise<void>;
  abstract castVote(input: VoteCastInput): Promise<VoteResult>;
}
```

错误约定：非法目标、正文为空、投票过期或越权选投返回领域错误；非题主与非管理员采纳返回无权限；结算流水写入失败时整笔采纳回滚。

## 4. Flow

以下伪代码说明评论落库与采纳结算的分支、顺序与幂等处理。

```ts
async function comment(d: Discussion, input: CreateCommentInput): Promise<CommentView> {
  assertWritable(principalOf(input.actorId));
  const entityId = decodeId(input.entityId);
  if (!input.content.trim() || entityId <= 0) throw domainError("INVALID_COMMENT");
  const target = await resolveTarget(input.entityType, entityId);
  if (!target || target.status === "deleted") throw domainError("TARGET_NOT_FOUND");

  await trust.evaluateComment({ actorId: input.actorId, meta: input.requestMeta }); // 只拒绝，不产生待审核

  const view = await tx(async (scope) => {
    const row = await scope.comments.insert({ ...input, entityId, status: "active" });
    if (input.entityType === "topic") {
      await scope.topics.touchLastComment(entityId, row.authorId, row.createdAt);
    } else if (input.entityType === "comment") {
      await scope.comments.incrReplyCount(entityId);
    }
    return row;
  });

  await members.incrCommentCount(input.actorId);
  await events.emit("comment.created", { memberId: input.actorId, commentId: view.id });
  return toView(view);
}

async function acceptAnswer(d: Discussion, input: AcceptAnswerInput): Promise<void> {
  const topic = await topics.get(input.topicId);
  if (!topic || topic.status !== "published") throw domainError("TOPIC_NOT_FOUND");
  if (topic.type !== "qa") throw domainError("NOT_A_QUESTION");
  if (topic.authorId !== input.actorId && !isAdmin(input.actorId)) throw domainError("NO_PERMISSION");

  const answer = await comments.get(input.commentId);
  if (!answer || answer.status !== "active" || answer.entityType !== "topic" || answer.entityId !== topic.id) {
    throw domainError("ANSWER_NOT_FOUND");
  }
  // 幂等：同一答案重复采纳直接成功返回，不重复结算
  if (topic.acceptedCommentId === answer.id) return;

  await tx(async (scope) => {
    await scope.topics.markSolved(topic.id, answer.id, now());
    if (topic.bountyScore > 0 && answer.authorId !== topic.authorId) {
      await scope.scores.add(answer.authorId, topic.bountyScore, "qa.bounty", topic.id);
    }
  });

  await discover.upsertTopicIndex(topic.id);
  await events.emit("qa.answer.accepted", { memberId: answer.authorId, topicId: topic.id, commentId: answer.id });
}
```

失败分支：目标内容不存在或已删除拒绝；正文为空拒绝；频控命中拒绝（评论没有审核队列，因此不落待审核）；非题主采纳拒绝；评论不属于该话题拒绝；结算写流水失败则整笔回滚，话题保持未解决。

恢复与幂等：采纳以「已采纳同一答案」短路，保证重复请求不重复发分；取消采纳必须写一条反向流水冲正，使净值归零；投票以「成员 + 投票」唯一约束保证一人一次，重复投递返回已投递；删除评论重复执行不改变结果。

## 5. Key Decisions

1. **采纳是唯一结算入口**：悬赏只能通过采纳发放，发布与编辑都不能触发结算。违反后果是积分可被绕过规则刷取。
2. **状态与流水同事务**：话题状态、采纳编号与悬赏流水要么一起成功，要么一起回滚。违反后果是「已解决但没付钱」或「付了钱但没解决」。
3. **采纳与取消必须成对**：取消必须冲正流水。当前实现只重置状态、不追回已发放积分，属于已知缺口，见 [校验记录](../review/#1-assumptions-and-open-questions)。
4. **评论只拒绝、不滞留**：评论没有独立的审核队列，因此频控命中时拒绝而不是落待审核，避免产生无人处理的内容。违反后果是出现不可见的孤儿内容。
5. **首屏为采纳答案留位**：回答置顶在数据层完成，而不是前端二次排序。违反后果是分页错位与重复展示。
6. **投票结果不落冗余状态**：「是否过期」由截止时间推导。违反后果是定时任务失效后状态不一致。

## 6. Acceptance

| 编号 | 前置 | 操作 | 预期 |
| --- | --- | --- | --- |
| DS-1 | 已登录，话题正常 | 发表一级评论 | 返回评论；话题评论数加一、最后回复更新；通知与任务事件触发 |
| DS-2 | 已登录 | 对不存在的目标发表评论 | 拒绝，不写库，计数不变 |
| DS-3 | 提问者，问答带悬赏 | 采纳某条回答 | 话题已解决、采纳编号写入、答主收到悬赏与流水、答主收到通知 |
| DS-4 | 已采纳同一回答 | 重复提交同一采纳请求 | 返回成功，答主积分不再增加（幂等） |
| DS-5 | 非题主、非管理员 | 尝试采纳 | 拒绝并返回无权限，话题状态不变 |
| DS-6 | 已采纳 | 取消采纳 | 话题回到未解决；悬赏被冲正为净零；索引与列表同步 |
| DS-7 | 单选投票 | 提交两个选项 | 拒绝，不写记录 |
| DS-8 | 已过截止时间 | 提交投票 | 拒绝，票数不变 |
| DS-9 | 同一成员 | 对同一投票重复投递 | 拒绝并提示已投票，票数不重复累加 |
| DS-10 | 评论作者 | 删除自己的评论 | 评论不可见，计数回退；管理员删除他人评论同样生效 |
