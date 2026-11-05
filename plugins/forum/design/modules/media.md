---
title: 媒体与附件
description: 上传存储适配、图片处理、附件计费下载与删除联动。
sidebar:
  order: 11
lastUpdated: 2026-11-05
---

## 1. Responsibility

media 负责接收二进制、交给正确的存储后端、返回可访问地址，并管理帖子附件的生命周期与下载计费；它不决定内容能否发布。**外围域：** 存储不可用时发布可以退化为纯文本，但附件功能不可用。

与相邻模块的分界：publish 只提交附件编号并触发绑定；config 提供存储与附件参数；growth 提供积分扣减能力；notice 不参与。

## 2. Features

| 能力 | 业务规则 |
| --- | --- |
| 存储后端 | 本地、阿里云 OSS、腾讯云 COS、AWS S3、兼容 S3 五种；同一时刻只启用一种 |
| 图片上传 | 校验内容嗅探出的类型必须是图片；生成唯一键；返回访问地址 |
| 远程图片转存 | 可按给定地址下载并转存到当前存储，用于导入内容 |
| 附件上传 | 需要附件功能开启；扩展名必须在白名单内；单文件大小与每帖数量受配置约束；文件名与大小随记录保存 |
| 附件归属 | 上传时归属上传者；绑定到帖子时校验「存在、属于本人、未绑定其他帖子」 |
| 下载 | 需要登录；帖子与附件均正常才可下载；作者本人或零积分直接放行并记录一次下载 |
| 计费下载 | 非作者且设置积分的附件，在事务内扣减积分、写积分流水、写下载记录，然后重定向到存储地址 |
| 重复下载 | 已有下载记录的成员不再扣分，只累加下载次数 |
| 删除联动 | 帖子删除时同事务软删除其附件 |
| 下载次数 | 每次成功重定向后累加；不因重复扣费而重复计费 |

## 3. Contract

```ts
interface UploadResult { url: string; key: string }

interface AttachmentView {
  id: string;
  fileName: string;
  fileSize: number;
  fileType: string;
  downloadScore: number;
  downloadCount: number;
  downloaded: boolean;                 // 当前成员是否已购买
}

abstract class MediaStore {
  abstract putImage(stream: ReadableStream, length: number, contentType: string): Promise<UploadResult>;
  abstract uploadAttachment(input: UploadAttachmentInput): Promise<AttachmentView>;
  abstract downloadAttachment(attachmentId: string, memberId: MemberId): Promise<string>; // 返回 302 目标
  abstract bindToTopic(topicId: string, memberId: MemberId, attachmentIds: string[]): Promise<void>;
  abstract softDeleteByTopic(topicId: string): Promise<void>;
}
```

错误约定：类型不允许、超过大小、超过数量、附件不存在或不属于本人，均返回领域错误且不写记录；存储写入失败不落附件行；积分不足返回明确错误且不写下载记录。

## 4. Flow

以下伪代码说明一次计费下载的顺序，顺序决定是否会「扣了钱拿不到文件」。

```ts
async function download(m: MediaStore, attachmentId: string, memberId: MemberId): Promise<string> {
  assertWritable(principalOf(memberId));
  const att = await attachments.get(attachmentId);
  if (!att || att.status !== "active" || att.topicId === 0) throw domainError("ATTACHMENT_NOT_FOUND");
  const topic = await topics.get(att.topicId);
  if (!topic || topic.status === "deleted") throw domainError("ATTACHMENT_NOT_FOUND");

  if (await downloads.exists(memberId, attachmentId)) {         // 已购买：直接放行
    await attachments.incrDownloadCount(attachmentId);
    return signedUrlOf(att);
  }
  if (att.ownerId === memberId || att.downloadScore <= 0) {     // 免费：记录后放行
    await downloads.insertIgnore(memberId, attachmentId);
    await attachments.incrDownloadCount(attachmentId);
    return signedUrlOf(att);
  }

  await tx(async (scope) => {                                   // 扣分、流水、下载记录同事务
    const member = await scope.members.get(memberId);
    if (member.score < att.downloadScore) throw domainError("INSUFFICIENT_SCORE");
    await scope.scores.add(memberId, -att.downloadScore, "attachment.download", attachmentId);
    await scope.downloads.insert(memberId, attachmentId);       // 唯一键：并发重复购买只成功一次
  });
  await attachments.incrDownloadCount(attachmentId);
  return signedUrlOf(att);
}
```

失败分支：附件未绑定帖子不可下载；帖子被删除不可下载；积分不足不扣分；并发重复下载由下载记录唯一键约束，第二次进入事务时视为已购买。

## 5. Key Decisions

1. **先鉴权再出地址**：不把存储地址提前暴露给未购买者。违反后果是积分形同虚设。
2. **扣分与下载记录同事务**：不允许扣分却没有购买凭据。违反后果是重复扣费。
3. **扩展名白名单由配置给出**：默认拒绝未知类型。违反后果是上传可执行内容。
4. **存储地址只存返回结果**：相对路径或完整地址，不拼本地绝对路径。违反后果是迁移后全部失效。
5. **删除与附件同事务**：帖子删除后附件不可再下载。违反后果是删除后仍可绕过。

## 6. Acceptance

| 编号 | 前置 | 操作 | 预期 |
| --- | --- | --- | --- |
| MD-1 | 附件开启、类型允许 | 上传附件并发布帖子 | 附件绑定成功，帖子详情返回附件列表 |
| MD-2 | 同上 | 上传不在白名单的扩展名 | 拒绝，无记录 |
| MD-3 | 他人帖子，附件需 10 积分 | 下载附件（积分充足） | 扣 10 分并写流水与下载记录，重定向到文件 |
| MD-4 | 已购买该附件 | 再次下载 | 不扣分，下载次数加一 |
| MD-5 | 积分不足 | 下载 | 拒绝并提示积分不足，无扣分记录 |
| MD-6 | 帖主本人 | 下载自己的附件 | 不扣分，下载次数加一 |
| MD-7 | 帖子已删除 | 下载其附件 | 返回不存在 |
| MD-8 | 存储不可用 | 上传附件 | 返回失败，不产生附件记录 |
