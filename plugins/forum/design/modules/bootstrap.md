---
title: 安装与初始化
description: 一次性口令、建库迁移、种子数据与站长创建。
sidebar:
  order: 13
lastUpdated: 2026-11-05
---

## 1. Responsibility

bootstrap 负责把「刚部署的空实例」变成「可登录可发帖的站点」：生成一次性口令、校验数据库、写配置、建表迁移、写种子数据并创建站长；它只在未安装状态下工作。**外围域：** 只在生命周期起点执行一次，但其失败会阻断全部能力。

与相邻模块的分界：config 负责运行期配置读写，bootstrap 只在安装时写入初始配置；account 负责登录，bootstrap 只在初始化时创建第一个成员。

## 2. Features

| 能力 | 业务规则 |
| --- | --- |
| 安装闸门 | 未安装时，除安装相关路径与「当前配置 / 当前用户」外，一律返回先决条件失败（HTTP 428），前端据此进入安装流程 |
| 一次性口令 | 未安装启动时生成 64 位十六进制口令，仅属主可读写地写入配置目录并打印到日志；安装时必须匹配 |
| 状态查询 | 返回是否已安装、数据库类型、是否为容器内建库 |
| 连接测试 | 支持 MySQL、PostgreSQL、SQLite；目标库必须为空，否则拒绝；连接超时给出明确提示 |
| 写配置 | 写入语言、数据库连接、标识编码密钥、索引目录 |
| 建表与迁移 | 按版本顺序执行迁移脚本，记录版本、是否成功、错误与重试次数；失败可重试 |
| 种子数据 | 站长角色与权限定义、默认节点、系统配置、等级配置、徽章、任务配置 |
| 创建站长 | 校验密码策略后创建账号，绑定站长角色；已存在同名账号时复用并绑定 |
| 欢迎内容 | 按安装语言生成一条欢迎话题，避免空站点 |
| 收尾 | 写入已安装标记并删除一次性口令；此后安装接口一律拒绝 |
| 容器内建库 | 通过环境变量声明内建数据库时，跳过连接测试并直接使用其连接信息 |

## 3. Contract

```ts
interface InstallStatus {
  installed: boolean;
  dbType: "mysql" | "postgresql" | "sqlite";
  dockerBuiltinDbType: string;
  dockerBuiltinMysql: boolean;
}

interface DbConfig {
  type: "mysql" | "postgresql" | "sqlite";
  host?: string;
  port?: string;
  database?: string;
  username?: string;
  password?: string;
}

interface InstallInput {
  siteTitle: string;
  siteDescription: string;
  baseURL: string;
  dbConfig: DbConfig;
  username: string;
  password: string;
  avatar: string;
  language: "zh-CN" | "en-US";
  setupToken: string;
}

abstract class Bootstrapper {
  abstract status(): Promise<InstallStatus>;
  abstract testConnection(config: DbConfig): Promise<void>;
  abstract install(input: InstallInput): Promise<void>;
}
```

错误约定：口令不匹配、已安装、密码不合规、目标库非空、迁移失败均返回可读错误；安装失败时保留已写配置以便重试，但不得写入「已安装」标记。

## 4. Flow

![安装时序：口令校验、空库校验、迁移、种子与站长创建](../assets/diagrams/install-sequence.svg)

<details>
<summary>图源码</summary>

```mermaid
sequenceDiagram
  autonumber
  actor O as 运维
  participant UI as 安装引导
  participant API as 安装接口
  participant DB as 关系型数据库
  participant FS as 配置目录

  O->>API: 启动服务（未安装）
  API->>FS: 生成一次性安装口令文件
  API-->>O: 日志与文件暴露口令
  O->>UI: 打开安装页
  UI->>API: 查询安装状态
  API-->>UI: 未安装，数据库类型与内建库标记
  O->>UI: 填写站点、数据库与站长账号
  UI->>API: 测试数据库连接
  API->>DB: 连接并校验目标库为空
  alt 非空或不可达
    API-->>UI: 拒绝并说明原因
  else 空库且可连通
    API-->>UI: 可继续
  end
  UI->>API: 提交安装（含一次性口令）
  API->>API: 校验口令、密码策略与未安装状态
  API->>FS: 写入运行配置与标识密钥
  API->>DB: 建表与执行版本化迁移
  alt 迁移失败
    API-->>UI: 失败，保留已写配置供重试
  else 迁移成功
    API->>DB: 写入种子（角色权限、节点、配置、等级、徽章、任务）
    API->>DB: 创建站长账号并绑定站长角色
    API->>DB: 生成欢迎话题
    API->>FS: 写入已安装标记并删除一次性口令
    API-->>UI: 安装成功
    UI->>UI: 跳转登录页
  end
```

</details>

失败分支：口令缺失或不匹配拒绝；已安装拒绝；密码不合规在连接数据库之前拒绝；非空库拒绝；迁移中途失败保留版本记录供重试；种子缺失站长角色时报错并停止，避免产生无人可登录的站点。

并发与幂等：安装全程互斥，同一时刻只有一个安装流程；迁移以版本号唯一约束保证不重复执行；重复提交安装时，已安装检查会直接拒绝。

## 5. Key Decisions

1. **一次性口令先于一切**：未安装实例一旦暴露公网，任何人都可能抢先创建站长。违反后果是站点被劫持。
2. **空库校验**：拒绝在已有数据的库上初始化。违反后果是覆盖或混淆生产数据。
3. **安装失败不写已安装标记**：允许修复后重试。违反后果是半初始化站点永远无法再次安装。
4. **种子与建站同一次安装完成**：缺少角色、节点或配置会导致可用性残缺。违反后果是「装好了但发不了帖」。
5. **口令用完即删**：单次有效。违反后果是安装接口长期可被重放。

## 6. Acceptance

| 编号 | 前置 | 操作 | 预期 |
| --- | --- | --- | --- |
| BT-1 | 未安装 | 访问任意业务接口 | 返回 428 与安装提示，不执行任何业务逻辑 |
| BT-2 | 未安装 | 提交正确口令、空库与合规密码 | 安装成功，可用站长账号登录，站点出现欢迎话题 |
| BT-3 | 未安装 | 提交错误口令 | 拒绝，不写配置、不建表 |
| BT-4 | 目标库已有表 | 测试连接 | 拒绝并提示使用空库 |
| BT-5 | 密码不满足策略 | 提交安装 | 在连接数据库前拒绝 |
| BT-6 | 已安装 | 再次调用安装接口 | 拒绝，不改变任何配置 |
| BT-7 | 迁移失败后重试 | 修复数据库后再次安装 | 从失败版本继续，最终成功 |
| BT-8 | 安装完成 | 读取配置目录 | 一次性口令文件已删除，已安装标记为真 |
