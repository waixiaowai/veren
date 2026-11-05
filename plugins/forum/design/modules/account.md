---
title: 账号与会话
description: 身份、会话凭证、登录方式、资料与写入资格的唯一权威。
sidebar:
  order: 1
lastUpdated: 2026-11-05
---

## 1. Responsibility

account 负责确立「你是谁」并为每次请求给出可判定的主体，并回答「你现在是否还能写入」；它不判断某个角色能否进入某个后台页面（交给 access），也不决定内容是否公开（交给 publish 与 trust）。**核心域。**

与相邻模块的分界：access 只消费 account 给出的角色与权限快照，不持有登录状态；publish 与 discuss 只在写入前调用一次写入资格检查，不自行解析令牌；notify 只按成员编号投递，不感知登录方式。

## 2. Features

| 能力 | 业务规则 | 协作对象 |
| --- | --- | --- |
| 注册 | 需要图形验证码；校验邮箱与用户名唯一；密码需满足长度与复杂度策略；昵称长度按站点语言取 2–12（中文）或 2–20（英文） | trust（验证码）、config（登录开关）、growth（注册后任务） |
| 密码登录 | 需要验证码；登录方式可被配置关闭，但站长始终可用密码登录，否则运营台将不可进入 | config、access |
| 短信登录 | 先申请短信验证码，再以验证码登录；手机号即账号 | notify（短信通道） |
| 第三方登录 | 微信、Google、GitHub 三种授权码登录；未绑定则创建成员并绑定，已绑定则复用同一成员；支持主动解绑 | 外部身份提供方 |
| 单点身份（OIDC） | 以「提供方 + 发行方 + 主体」三元组唯一绑定本地成员；只保存身份断言，不保存对方令牌 | 外部身份提供方、config |
| 会话 | 登录签发令牌；令牌带过期时间（默认 7 天，可配置）；同时写入安全 Cookie 与登录响应；请求可用请求头覆盖 | — |
| 当前主体 | 返回成员资料、角色、权限码集合、是否已设密码、邮箱验证状态 | access |
| 资料维护 | 昵称、头像、主页、个人描述、性别、生日、个人中心背景图；昵称与头像即时生效 | media（上传） |
| 邮箱验证 | 发送验证码邮件，以一次性令牌完成验证；验证后标记邮箱已验证 | notify、config |
| 找回密码 | 发送重置邮件，令牌一次性、短期有效；重置后旧密码立即失效 | notify |
| 禁言与禁用 | 禁用使成员完全不可登录；禁言只阻断写入，仍可登录、浏览与查看通知 | console（处置入口） |
| 写入资格检查 | 未登录、禁用、禁言中、新用户观察期分别返回稳定错误码 | publish、discuss、engage |

## 3. Contract

```ts
type MemberId = string;

interface RegisterInput {
  username: string;
  email: string;
  password: string;
  rePassword: string;
  nickname: string;
  captcha: CaptchaProof;
}

interface SignInInput {
  loginName: string;          // 用户名、邮箱或手机号
  password: string;
  captcha: CaptchaProof;
  redirect?: string;
}

interface CaptchaProof {
  id: string;
  code: string;
  protocol: 1 | 2;            // 两代验证码协议并存，按协议校验
}

interface SessionTicket {
  token: string;
  expiresAt: number;          // 毫秒时间戳
}

interface Principal {
  memberId: MemberId;
  nickname: string;
  status: "active" | "disabled";
  forbiddenUntil: number;     // 0 表示未被禁言
  observedUntil: number;      // 0 表示已过观察期
  roles: string[];            // 角色编码，如 owner
  permissions: string[];      // 权限码，如 dashboard.topic.audit
  emailVerified: boolean;
  passwordSet: boolean;
}

interface SignInResult {
  session: SessionTicket;
  principal: Principal;
  redirect: string;
}

abstract class IdentityGate {
  abstract register(input: RegisterInput): Promise<SignInResult>;
  abstract signIn(input: SignInInput): Promise<SignInResult>;
  abstract resolve(token: string): Promise<Principal | null>;
  abstract revoke(token: string): Promise<void>;
  abstract assertWritable(principal: Principal | null): void;
}
```

错误约定：所有失败以结构化错误抛出，携带稳定 `code` 与本地化 `message`；`code` 取值见 [错误码与状态模型](../errors/)。密码错误与账号不存在返回同一文案，不泄露账号是否存在。

## 4. Flow

以下伪代码用于说明登录与主体解析的分支、返回值和失败处理，不涉及具体实现。

```ts
async function signIn(gate: IdentityGate, input: SignInInput): Promise<SignInResult> {
  verifyCaptcha(input.captcha);                       // 失败抛 1000
  const member = await findByLoginName(input.loginName);
  if (!member || !verifyPassword(input.password, member.passwordHash)) {
    throw domainError("INVALID_CREDENTIALS", "账号或密码不正确");
  }
  if (member.status !== "active") throw domainError("MEMBER_DISABLED", 1002);
  if (!hasRole(member, "owner") && !config.passwordLoginEnabled) {
    throw domainError("PASSWORD_LOGIN_DISABLED", "当前站点已关闭密码登录");
  }

  const session = await gate.issueSession(member.id, config.tokenExpireDays);
  writeCookie(SESSION_COOKIE, session.token, { httpOnly: true, expiresInDays: 365 });
  await markDailyVisitOnce(member.id);                // 每日登录只计一次
  await emit("member.login", { memberId: member.id, at: now() });
  return { session, principal: toPrincipal(member), redirect: input.redirect ?? "/" };
}

async function resolvePrincipal(token: string | null): Promise<Principal | null> {
  if (!token) return null;
  const record = await tokens.find(token);
  if (!record || record.status === "revoked") return null;
  if (record.expiresAt <= now()) return null;         // 过期按未登录处理
  const member = await members.find(record.memberId);
  if (!member || member.status !== "active") return null;
  return toPrincipal(member);
}

function assertWritable(principal: Principal | null): void {
  if (!principal) throw domainError("NOT_LOGIN", 1);
  if (principal.status === "disabled") throw domainError("MEMBER_DISABLED", 1002);
  if (principal.forbiddenUntil > now()) throw domainError("FORBIDDEN", 1001);
  if (principal.observedUntil > now()) throw domainError("OBSERVING", 1003);
}
```

分支说明：注册在验证码或唯一性校验失败时不写库；登录失败不签发令牌；解析失败返回空主体而不抛错，由调用方决定是否要求登录；退出登录把当前令牌置为已撤销，不影响同一成员在其他设备上的令牌。

## 5. Key Decisions

1. **主体只能来自会话**：写入归属从解析结果取，请求体里的成员标识仅作为「目标对象」。违反后果是水平越权，任何前端校验都救不回来。
2. **令牌可撤销、可过期**：令牌是随机串，服务端持有记录与状态；退出即撤销。违反后果是登出后仍可冒用。
3. **登录方式开关不能锁死自己**：站长始终保留密码登录通道。违反后果是关闭密码登录后运营台永久不可进入。
4. **第三方身份只做绑定，不做主身份**：本地成员是唯一主体，第三方标识只用于匹配。违反后果是成员身份随外部提供方漂移。
5. **禁言与禁用分离**：禁言只拦写入，禁用拦一切。违反后果是处置过重导致成员无法查看自己的通知。
6. **观察期是写入门槛而非状态**：以注册时间推导，不落库。违反后果是状态与时间双写不一致。

## 6. Acceptance

| 编号 | 前置 | 操作 | 预期 |
| --- | --- | --- | --- |
| AC-1 | 站点已安装，账号可用 | 正确账号、密码与验证码登录 | 返回令牌与主体，Cookie 写入，后续请求可识别登录 |
| AC-2 | 同上 | 提交错误验证码 | 返回 1000，不签发令牌，不写任何登录记录 |
| AC-3 | 成员已被禁用 | 尝试登录 | 返回 1002；已签发的旧令牌也不再解析出主体 |
| AC-4 | 成员处于禁言期 | 登录并发帖 | 登录成功；发帖返回 1001；浏览与消息读取仍可用 |
| AC-5 | 已登录 | 令牌过期后访问需登录接口 | 返回 1；重新登录后恢复；旧令牌不能续期 |
| AC-6 | 第三方账号首次登录 | 完成授权码登录 | 创建成员并绑定；再次登录复用同一成员，不重复创建 |
| AC-7 | 成员已登录 | 退出登录 | 当前令牌被撤销；其他设备令牌仍有效 |
| AC-8 | 关闭密码登录且当前主体为站长 | 站长登录运营台 | 仍可登录，并可在运营台重新开启密码登录 |
