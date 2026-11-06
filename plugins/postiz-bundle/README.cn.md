# @veren/postiz-bundle（内容排期发布组合包）

只带配置的 profile 层：一步装好本仓的内容排期发布技术栈。

## 什么情况下用它

当一个 DSH profile 需要携带内容排期发布工作台时用它：它插入 `@veren/postiz` 行
（持久发布库、渠道适配器、撰写/排期/投递链路、投递队列、HTTP 网关，以及
`/apps/postiz` 下的日历页与详情页）与 `@veren/postiz-ui` 行（浏览器面板：
「内容排期」侧栏入口及其日历页）。

自己组装这些 loader 行时不用它；只想要无头存储、不要应用层或面板时也不用它。

## 它做什么

- 只插入两条 loader 行，按依赖顺序：`{ id: postiz, name: '@veren/postiz' }` 与
  `{ id: postiz-ui, name: '@veren/postiz-ui' }`——面板读写宿主行挂载的网关，
  所以必须排在后面。
- 声明 `@veren/app-host-bundle` 作为依赖，因此应用框架的行（应用注册表、页面
  注册表、任务中心、app-host）由那一个组合包插入——同装多个应用组合包也不会
  重复插行。
- 零运行时代码：成员插件作为普通依赖随行。

## 从应用市场安装（已发布）

本组合包已发布到 `https://npm.veren.top/` 并通过市场索引列出（`@veren/postiz-bundle`，
分类 automation，标签 official）。在 DSH 的「发现」页搜索「内容排期」安装，或命令行：

```bash
# DSH_HOME 必须是目标环境自己的 home；这里的例子是稳定测试节点
$env:DSH_HOME='deepseek\.dsh'
pnpm --dir deepseek/deepseek-harness dsh plugin --profile web add @veren/postiz-bundle
```

成员包 `@veren/postiz`、`@veren/postiz-ui` 与运行时依赖 `@veren/effects` 同样已发布到该
registry，因此这次安装不需要 tarball、不需要 `file:` 改写。

## 本地 tarball 安装

`node scripts/pack.mjs` 把每个成员（外加尚未发布到 registry 的第一方依赖
`@veren/effects`）打成 tarball，并把组合包的成员依赖改写成这些同级 tarball
（本地安装唯一被允许的 `file:` 改写）。

`node scripts/verify-gateway.mjs [baseUrl]` 随后对运行中的节点走一遍
「接渠道 → 提交 → 发布 → 读回」并逐步断言。

## 命令

```bash
pnpm --dir plugins/postiz-bundle test
node plugins/postiz-bundle/scripts/pack.mjs
node plugins/postiz-bundle/scripts/verify-gateway.mjs http://127.0.0.1:3080
pnpm --dir deepseek/deepseek-harness dsh plugin --profile web add plugins/postiz-bundle
```
