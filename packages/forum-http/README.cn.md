# @veren/forum-http

一个信封、一条请求流水线、没有业务规则。

## 什么时候用它

当论坛的能力必须经 HTTP 对外提供时依赖本包：每个端点返回同一个信封，每次请求走同样的四步，每个领域拒绝都带着自己的码原样到达客户端。

**不要**用它实现规则。如果你发现自己在写关于内容状态或成员状态的 `if`，那条规则属于拥有它的模块。

## 它包含什么

| 模块 | 内容 |
| --- | --- |
| `envelope.ts` | `Envelope`、`CursorPage`、`OffsetPage`、`ok`、`fail`、`envelopeOf`、`cursorPage`、`offsetPage` |
| `pipeline.ts` | `runPipeline`、`findRoute`、`matchPath`、`RouteEntry`、`PipelineDeps` |

## 它强制执行的规范

- **安装闸门先于一切**，因为未安装的站点没有可用于认证的站长（SYS-02）。
- **身份先于权限被解析**，因为「你是否登录」与「你是否可以」是两个答案（SYS-04）。
- **三种拒绝走三条路**：安装闸门用 `428`（前置条件）、缺少会话用 `401`、权限拒绝用 `200` 加错误信封——`2` 是运营台必须渲染的业务答案。
- **HTTP 状态只承载传输事实。** 业务结果（含其数字码）活在信封里，因此客户端只读一种形状、只按一个数字分支。
- **意外错误永不到达浏览器。** 堆栈或驱动消息变成通用码加固定文案；只有结构化拒绝保留自己的码与文案。

## 开发

```bash
pnpm --filter @veren/forum-http test
pnpm --filter @veren/forum-http typecheck
pnpm --filter @veren/forum-http build
```

源码的 JSDoc 一律双语（中/英）。
