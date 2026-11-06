# @veren/forum

论坛的根宿主包：它把十六个领域包装配成一个运行中的站点，自身不拥有别的任何东西。

## 什么时候用它

通过 `@veren/forum-bundle` 安装本包，当一个 DSH 部署需要完整的社区站点时：账号与会话、发布、讨论与采纳、治理、成长、
互动、通知、检索、媒体、运营台，以及首次安装引导。

当只需要某一项能力时，直接依赖对应的 `@veren/forum-*` 包——每条规则只住在其中一个包里，且每个包都能在没有数据库、
没有 Cordis 上下文、没有时钟的情况下单独测试。

## 它包含什么

| 模块 | 内容 |
| --- | --- |
| `config.ts` | 插件 schema：数据库方言与凭据、上传驱动、安装口令文件、HTTP 与 Remote 开关 |
| `database.ts` | `openDatabase` / `dataSourceOptionsOf`——一个 `DataSource` 同时承载论坛表与 `@veren/auth-core` 的表 |
| `service.ts` | `ForumService`——生命周期所有者；打开数据库、暴露配置服务与主体接缝 |
| `index.ts` | Loader 调用的插件入口（`name`、`Config`、`apply`） |
| `meta.ts` | 注册名与唯一的硬注入（`verenOrm`） |

## 它装配的包

| 包 | 设计章节 |
| --- | --- |
| `@veren/forum-domain` | 名词表、错误码、状态机、实体形状 |
| `@veren/forum-store` | 每张表的 ORM 实体 |
| `@veren/forum-config` | 强类型配置、受控写入、公开读取面 |
| `@veren/forum-access` | 角色、权限码、唯一判定 |
| `@veren/forum-account` | auth-core 适配层、写入资格 |
| `@veren/forum-trust` | 准入闸门、举报、禁言、审计 |
| `@veren/forum-publish` | 话题、文章、审核、置顶 |
| `@veren/forum-discuss` | 评论、采纳、投票 |
| `@veren/forum-growth` | 任务、积分、经验、等级、徽章 |
| `@veren/forum-engage` | 点赞、收藏、关注、签到 |
| `@veren/forum-notify` | 站内信、邮件、节流、失败隔离 |
| `@veren/forum-discover` | 检索索引、重建、站点地图、导航 |
| `@veren/forum-media` | 上传、附件、计费下载 |
| `@veren/forum-console` | 概览、列表协议、审计轨迹 |
| `@veren/forum-bootstrap` | 安装闸门、一次性口令、种子 |
| `@veren/forum-http` | 信封、请求流水线、分页形状 |

## 它遵守的设计规范

- **一个数据库。** 论坛表与 auth-core 表共用一个 `DataSource`，因此成员的会话与其内容活在同一事务范围内。
- **配置只有一个主人。** 运行期可改的设置住在 `@veren/forum-config`，从运营台编辑；只有部署事实（数据库、上传路径、
  口令文件）住在本包的 schema 里。
- **构造函数接收自己的依赖。** 只注入 `verenOrm`；运行期不探测任何东西。
- **话题详情返回整棵回复树。** `GET /api/topic/:id` 答出该楼层的每一条评论，嵌套呈现——每个节点带着自己的层级（`1` 到
  `10`）与直接子回复——而不是一份扁平的一级评论清单。

## 开发

```bash
pnpm --filter @veren/forum test
pnpm --filter @veren/forum typecheck
pnpm --filter @veren/forum build
```

源码的 JSDoc 一律双语（中/英）。
