# @veren/game-auth

当游戏 HTTP 面需要接受 DSH 外壳已认证的浏览器会话、而不是让用户粘贴操作令牌时使用：它按宿主的 `client-connection/browser-session` 签名密钥校验签名过的 `dsh-auth-*` Cookie，给出允许/拒绝判定，且不修改宿主的 Connection 代码。如果写入只用操作令牌，或部署有意在 loopback 上保持匿名，则不需要它。

## 校验内容

- Cookie 名 `dsh-auth-<base64url(sha256(authority))>`，authority 在明文 HTTP 下为 `host`，在 TLS 下为 `origin`；
- 值 `<v1|v2>.<base64url(payload)>.<base64url(HMAC-SHA256(secret, payload))>`；
- 载荷含 `version`、`authority`、`issuedAt`、`expiresAt`（API Cookie 还有 `id`），必须未过期且受众一致。

## 开发

```bash
pnpm --filter @veren/game-auth build
pnpm --filter @veren/game-auth test
```
