# @veren/agent-person-bundle

agent-person 能力的 profile 组合包：一条 patch 行，按默认策略插入
`@veren/agent-person` 主机插件。

适用于：profile 想把"人、会话绑定、身份提示词注入"作为一行装好。主机插件由其它
方式组装时不需要本包。

## 它做什么

- 插入 `agent-person` 行：`autoBind: true`、`injectStory: true`、
  `injectAge: false`（年龄永不进提示词——组合包钉住这一条）、
  `avatarMaxChars: 2048`、`storyMaxChars: 4000`。
- profile 可按 id 覆盖该行；覆盖一行会替换其整个 config，需重述全部键。

## 安装

```sh
dsh plugin --profile web add <path>/plugins/agent-person-bundle
```
