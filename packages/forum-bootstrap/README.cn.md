# @veren/forum-bootstrap

把一个空部署变成有人能登录的站点——只发生一次，且重试安全。

## 什么时候用它

当刚部署的实例必须在拥有站长之前就被保护起来，以及当运营者执行安装流程时，依赖本包：一次性口令、空库前置条件、
迁移、种子数据与第一位管理员。

**不要**用它做安装之后发生的任何事。标记写入之后，配置写入属于 `@veren/forum-config`，账号创建属于
`@veren/auth-core`。

## 它包含什么

| 模块 | 内容 |
| --- | --- |
| `gate.ts` | `mayPassInstallGate`、`isInstallPath`、`installRequiredBody`——428 闸门及其放行清单 |
| `install.ts` | `Installer`（状态与安装）、`ensureSetupToken`、`mintSetupToken`、`timingSafeEqual` |
| `ports.ts` | `BootstrapStore`、`SetupTokenFile` 及安装相关形状 |

## 它强制执行的规范

- **闸门默认拒绝。** 安装前只有安装相关路径与安装页需要的两个读取（`/api/config/configs`、`/api/user/current`）
  可以通过。`/api/installer-anything` 这类形似前缀不能通过。
- **口令先于一切。** 否则暴露到公网的新实例会被第一个开口的人占下。
- **密码策略在碰数据库之前检查**——弱密码不该换来一次连接尝试。
- **非空数据库被拒。** 在别人的数据上初始化是不可挽回的。
- **安装标记最后写入。** 迁移失败会留下可安装的站点与完整的口令文件，运营者修好原因后重试。
- **口令单次有效且成功后即删除**，因此安装端点无法被重放。
- **口令住在文件而不是行里。** 它所保护的数据库可能还不存在。

## 开发

```bash
pnpm --filter @veren/forum-bootstrap test
pnpm --filter @veren/forum-bootstrap typecheck
pnpm --filter @veren/forum-bootstrap build
```

源码的 JSDoc 一律双语（中/英）。
