# @veren/forum-account

论坛的身份解析与写入资格，建立在 `@veren/auth-core` 之上。

## 什么时候用它

当论坛的某个模块需要回答**这次请求是谁**或**该成员此刻能否写入**时依赖本包：它把 auth-core 的会话映射到论坛的资料、角色与权限码，并返回站点固定的写入资格码。

**不要**用它实现登录。注册、密码登录、会话令牌、邮箱验证与找回密码都是 `@veren/auth-core` 的端点（`/sign-up/email`、`/sign-in/email`、`/get-session`、`/sign-out`、`/revoke-session*`、`/send-verification-email`、`/verify-email`、`/reset-password`）。本包不持有密码摘要、不签发令牌、不写 Cookie。

## 它包含什么

| 模块 | 内容 |
| --- | --- |
| `ports.ts` | 各接缝：`AuthGateway`（auth-core）、`MemberProfileStore`（论坛自己的资料）、`RoleSeam`（授权）、`AuthUser` |
| `adapter.ts` | `resolvePrincipal`、`principalFor`、`ensureProfile`、`memberIdOf`、`updateProfile` |
| `eligibility.ts` | `assertWritable`——每个写入模块都会调用的唯一闸门——以及派生的观察期 |
| `profile.ts` | 资料校验与逐字段补丁 |
| `vocabulary.ts` | 字符计数、语言相关昵称边界、回跳安全 |

## 它与 auth-core 的分工

| 关注点 | 归属 |
| --- | --- |
| 你是谁、怎么登录、邮箱验证、找回密码 | `@veren/auth-core` |
| 社区资料：昵称、头像、简介、计数 | 本包 |
| 角色 → 权限码 | `@veren/forum-access` |
| 该成员此刻能否写入（`1`/`1001`/`1002`/`1003`） | 本包 |

论坛成员编号由 auth-core 的 user 编号**派生**（`u_<userId>`），只有这一个方向：论坛绝不制造 auth-core 没有签发的身份，因此请求体永远无法指定一个会话并未解析出的成员。

## 它强制执行的规范

- **主体只来自会话，永不来自请求体。** 这正是防止水平越权的依据。
- **观察期是派生的，不存储。** 它是注册时刻与配置时长的比较，因此不会与时钟漂移。
- **禁言与禁用不同。** 禁言只拦写入（`1001`）；禁用拦一切（`1002`）。
- **检查顺序固定**：未登录、禁用、禁言、观察期——各有自己的码，客户端因此能给出正确的下一步。

## 开发

```bash
pnpm --filter @veren/forum-account test
pnpm --filter @veren/forum-account typecheck
pnpm --filter @veren/forum-account build
```

源码的 JSDoc 一律双语（中/英）。
