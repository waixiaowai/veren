# @veren/agent-person-ui

agent-person 的网页：一个侧栏面板，把每个人渲染成头像卡片（姓名、昵称、职业、仅资料
页的年龄、故事、离职标记），新建/编辑/离职/复职都通过与宿主门面相同的 `agent-person`
远端端点写入。

适用于：需要人管理"会话以谁运行"。人由其它方式管理时不需要本包。

## 它做什么

- 在浏览器手工挂载 `agent-person` 远端命名空间（`createTypertRemoteInfo`，notebook-ui
  先例——本包在 Harness 检出仓库之外）。
- 注册一个 `main` 面板槽位与一个侧栏入口；面板读取单一可观察对象，每次成功写入后重发。
- 头像有 URL 用 URL，无 URL 回落首字母瓦片；年龄与故事只在这里显示——提示词永远看不到。
- 文案全部归 locale 所有（`agentPerson` 命名空间，中英）。

## 安装

随 `@veren/agent-person-bundle` 的 profile 组合安装（组合包把这一行插在主机插件旁边），
或单独 `dsh plugin --profile web add <path>/plugins/agent-person-ui`。探测运行中的服务
前先重建 bundle（`pnpm --filter @veren/agent-person-ui build`）——registry 供的是
`lib/client.js`，不是源码。

## 已知限制与后续工作

- "新会话选谁"（选择器）延后；本面板管理名册。
- 组件渲染在 GUI 测试层（装配侧的 `pnpm run test:gui`）；本包自己的套件只覆盖源的发布
  纪律。
