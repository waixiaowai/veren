# @veren/postiz-bundle（内容排期发布组合包）

只带配置的 profile 层：一步装好本仓的内容排期发布技术栈。

## 什么情况下用它

当一个 DSH profile 需要携带内容排期发布工作台时用它：它插入唯一一条
`@veren/postiz` 行，带出持久发布库、渠道适配器、撰写/排期/投递链路、投递队列，
以及 `/apps/postiz` 下的日历页与详情页。

自己组装这些 loader 行时不用它；只想要无头存储、不要应用层时也不用它。

## 它做什么

- 只插入一条 loader 行：`{ id: postiz, name: '@veren/postiz' }`。
- 声明 `@veren/app-host-bundle` 作为依赖，因此应用框架的行（应用注册表、页面
  注册表、任务中心、app-host）由那一个组合包插入——同装多个应用组合包也不会
  重复插行。
- 零运行时代码：成员插件作为普通依赖随行。

## 命令

```bash
pnpm --dir plugins/postiz-bundle test
pnpm --dir deepseek/deepseek-harness dsh plugin --profile web add plugins/postiz-bundle
```
