# @veren/agent-person-ui

agent-person 的网页：一个侧栏面板，把每个人渲染成头像卡片（姓名、昵称、职业、仅资料
页的年龄、故事、离职标记），新建/编辑/离职/复职都通过与宿主门面相同的 `agent-person`
远端端点写入。

适用于：需要人管理"会话以谁运行"。人由其它方式管理时不需要本包。

## 它做什么

- 在浏览器手工挂载 `agent-person` 远端命名空间（`createTypertRemoteInfo`，notebook-ui
  先例——本包在 Harness 检出仓库之外）。
- 注册一个 `main` 面板槽位与一个侧栏入口；面板读取单一可观察对象，每次成功写入后重发。
- 在外壳主面板里渲染居中的内容列。所有控件都是 DSH 原语（`Button`、`Input`、`Tag`），
  新建/编辑表单在 DSH `Modal` 里打开——遮罩、阴影、Escape、初始焦点与焦点归还都由它
  提供；本包的两个样式表只负责布局。
- 只用 `--dsw-*` 设计系统令牌（归 `ui-theme` 所有）：语义颜色别名、圆角尺度、字体角色
  与阴影。中性描边画 0.5px，悬停样式放在 `@media (hover: hover)` 内，遵循 Harness 的
  Web 样式规范。
- 职业可选项 = 名册已有的 ∪ 部署的 agent 预设（经宿主的 `agentPresets` 命名空间读）——
  名册为空时表单也有可选项。
- 头像有 URL 用 URL，无 URL 回落首字母瓦片；年龄与故事只在这里显示——提示词永远看不到。
- 文案全部归 locale 所有（`agentPerson` 命名空间，中英）。

## 线上契约

宿主方法没有编译出 TypeScript 元数据，Gateway 因此从方法签名推导每个端点的参数列表，
并与线上 `args` 精确匹配：每个端点只收一个 `request` 字段，业务对象整体放在里面。
`src/client/remote.ts` 在一个工厂里铸造该参数，`tests/remote.spec.ts` 钉住描述符——
不一致的 contribution 会被 `gateway/arguments-invalid` 拒绝，面板随之显示加载错误且
名册为空。

## 安装

随 `@veren/agent-person-bundle` 的 profile 组合安装（组合包把这一行插在主机插件旁边），
或单独 `dsh plugin --profile web add <path>/plugins/agent-person-ui`。探测运行中的服务
前先重建 bundle（`pnpm --filter @veren/agent-person-ui build`）——registry 供的是
`lib/client.js`，不是源码。

## 已知限制与后续工作

- "新会话选谁"（选择器）延后；本面板管理名册。
- 组件渲染在 GUI 测试层（装配侧的 `pnpm run test:gui`）；本包自己的套件只覆盖描述符与
  源的发布纪律。
