---
title: 配置
description: 站点配置键值、强类型读取面、模块开关与字典。
sidebar:
  order: 10
lastUpdated: 2026-11-05
---

## 1. Responsibility

config 负责把站点行为中被运营者关心的部分变成可读、可校验、可缓存的配置项，并向业务模块提供强类型读取方法；它不解释业务规则。**外围域：** 配置缺失时必须有默认值，不能让站点启动失败。

与相邻模块的分界：account 读取登录开关，publish 读取模块与发帖门槛，trust 读取频控与词表开关，media 读取上传与附件参数，notify 读取通知类型；所有读取都走 config，不直接访问存储。

## 2. Features

| 能力 | 业务规则 |
| --- | --- |
| 站点信息 | 标题、描述、关键字、Logo、站点地址、导航、公告、关于页内容、页脚链接 |
| 模块开关 | 动态、讨论、问答、文章四类内容模块各自开关；关闭后发布被拒绝、前台入口隐藏 |
| 发帖门槛 | 发帖需邮箱验证、发帖验证码、新用户观察期秒数、Token 有效天数 |
| 审核开关 | 话题与文章是否进入审核 |
| 问答悬赏 | 是否开启、积分上下限、是否必填 |
| 登录配置 | 密码、微信、短信、Google、GitHub、OIDC 提供方；每个提供方独立开关与凭据 |
| 上传配置 | 存储方式（本地、阿里云、腾讯云、AWS、兼容 S3）与各自凭据 |
| 附件配置 | 是否开启、允许扩展名、单文件大小上限、每帖数量上限 |
| 邮件配置 | SMTP 主机、端口、账号、密码、是否加密 |
| 通知配置 | 每种消息类型的站内信开关与邮件开关、邮件节流间隔 |
| 脚本注入 | 最多 20 条；名称 ≤200 字符；单条代码 ≤20 KB；分外部脚本与内联脚本，支持异步、延迟与跨域属性 |
| 内容样式 | 列表样式（标准、紧凑）与推荐标签 |
| 字典 | 字典类型与字典项，供运营台下拉与枚举展示 |
| 公开读取面 | 未登录可读的配置子集（站点信息、模块开关、登录可用方式、安装状态） |

## 3. Contract

```ts
interface ConfigSnapshot {
  site: { title: string; description: string; baseUrl: string; logo: string; keywords: string };
  modules: { tweet: boolean; topic: boolean; qa: boolean; article: boolean };
  publish: { topicPending: boolean; articlePending: boolean; topicCaptcha: boolean;
             emailVerifiedForTopic: boolean; emailVerifiedForArticle: boolean; emailVerifiedForComment: boolean;
             observeSeconds: number; tokenExpireDays: number };
  qa: { bountyEnabled: boolean; bountyMin: number; bountyMax: number; bountyRequired: boolean };
  login: LoginOptions;
  upload: UploadOptions;
  attachment: { enabled: boolean; allowedTypes: string[]; maxSizeMB: number; maxCount: number };
  notice: Record<MessageType, { site: boolean; email: boolean }>;
  emailNoticeIntervalSeconds: number;
  scriptInjections: ScriptInjection[];
}

abstract class ConfigStore {
  abstract snapshot(): Promise<ConfigSnapshot>;             // 带缓存，写入后失效
  abstract adminView(): Promise<Record<string, unknown>>;   // 含敏感字段，仅运营台
  abstract save(patch: Record<string, unknown>, operatorId: MemberId): Promise<void>;
}
```

错误约定：读取未知键返回类型默认值并记录一次告警；写入非法结构（导航项缺字段、脚本超限、频控窗口为负）直接拒绝并指出字段路径；配置值无法解析时保留旧值。

## 4. Flow

以下伪代码说明写入阶段的校验与缓存失效顺序。

```ts
async function save(cfg: ConfigStore, patch: Record<string, unknown>, operatorId: MemberId): Promise<void> {
  assertPermission(operatorId, "dashboard.setting.update");
  const current = await cfg.adminView();

  const next = { ...current, ...patch };
  validateSiteNavs(next.siteNavs);           // 结构、层级、链接协议
  validateFooterLinks(next.footerLinks);
  validateAboutPage(next.aboutPageConfig);
  validateScriptInjections(next.scriptInjections); // 条数、名称长度、代码长度
  validateAntiAbuse(next.antiAbuseConfig);         // 窗口与次数必须为正
  validateLoginConfig(next.loginConfig);           // OIDC 提供方键唯一且必填项齐全
  validateQaBounty(next);                          // 下限不得大于上限

  await tx(async (scope) => {
    for (const [key, value] of Object.entries(next)) await scope.config.put(key, value);
    await scope.audit.write(operatorId, "update", "config", 0, "settings saved");
  });
  await cfg.invalidateCache();                       // 提交后失效，避免读到旧值
}
```

失败分支：任一校验失败则不写任何键，返回具体字段；写入中途失败整体回滚；缓存失效失败时允许旧配置继续服务一个窗口，并在下一次写入重试。

## 5. Key Decisions

1. **配置读取必须带默认值**：缺失即用默认。违反后果是升级后因缺少新键而启动失败。
2. **写入先校验后落库，一次提交全部键**：不做部分保存。违反后果是站点进入半配置状态。
3. **敏感项只出现在运营台读取面**：公开读取面过滤凭据与密钥。违反后果是密钥泄露给匿名访客。
4. **脚本注入有硬上限**：条数、长度、类型白名单。违反后果是运营台被当作任意代码入口。

## 6. Acceptance

| 编号 | 前置 | 操作 | 预期 |
| --- | --- | --- | --- |
| CF-1 | 管理员 | 修改站点标题并保存 | 前台标题即时变化，缓存已失效 |
| CF-2 | 管理员 | 提交非法脚本注入（超长） | 拒绝保存，指出字段，旧配置仍生效 |
| CF-3 | 管理员 | 关闭问答模块 | 发布问答被拒，前台入口隐藏；已存在内容仍可读 |
| CF-4 | 管理员 | 设置悬赏下限大于上限 | 拒绝保存 |
| CF-5 | 匿名访客 | 读取公开配置 | 不含 SMTP 密码、OAuth 密钥与上传密钥 |
| CF-6 | 站点升级后缺少新键 | 启动并读取配置 | 使用默认值启动，记录一次告警 |
