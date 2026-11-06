# @veren/agent-person

智能体会话的持久**人**身份层。职业（agent preset）回答"能做什么"，人回答"是谁"——
姓名、昵称、仅资料页的年龄、URL 头像与故事。数据归属跟人，能力跟职业，会话钉住它
出发时的二元组。

适用于：会话要以"某个具体的人"运行；多个人共用一个职业但不得共用笔记、游标与署名；
身份需要跨模型、跨引擎保持连续。匿名部署人格够用时不需要本插件。

## 它做什么

- 人与其职业集合存进 `agent_person` 存储域；每个会话一条绑定，存进
  `agent_person_binding` 域。
- 订阅被 await 的 `agent/created` serial 事件，因此每个 agent 在**首回合之前**
  必然已绑定到人——这是框架保证，不靠抢时序。
- 把身份注入渲染出的系统提示词：`person_name` / `person_nickname` /
  `person_story` 三个提示词变量（无条件注册，因为插值是严格的），以及存在故事时
  追加在部署人格之后的 `person:identity` 段。
- 绝不写会话事件、绝不碰 `SessionHeader`，因此官方 reader 始终接受本插件参与的日志。

## 配置

| 键 | 默认 | 含义 |
| --- | --- | --- |
| `autoBind` | `true` | 未显式指名人的会话按策略绑定。 |
| `defaultPerson` | `''` | 无职业匹配时的兜底人 id。 |
| `injectStory` | `true` | 故事是否进提示词。 |
| `injectAge` | `false` | 年龄永不进提示词；只进资料页。 |
| `avatarMaxChars` | `2048` | 头像 URL 长度上限（仅 http/https）。 |
| `storyMaxChars` | `4000` | 故事长度上限。 |

## 门面

```ts
import { AgentPersonToken } from '@veren/agent-person';

const persons = ctx.get(AgentPersonToken);
const ada = await persons.create({ name: 'Ada', professions: ['standard'], story: 'Pioneered compilers.' });
await persons.bind('session-1', ada.id);          // 显式绑定，先于首回合
const who = await persons.personOf('session-1');  // 绑定的人视图
```

错误结构化：`AGENT_PERSON_NOT_FOUND`、`AGENT_PERSON_INVALID`、
`AGENT_PERSON_DEPARTED`、`AGENT_PERSON_PROFESSION_UNKNOWN`、
`AGENT_PERSON_ALREADY_STARTED`。

## 安装

装组合包，不装成员插件：

```sh
dsh plugin --profile web add <path>/plugins/agent-person-bundle
```

组合包以默认策略插入主机插件；profile 可按 id 覆盖 `agent-person` 行（覆盖一行会
替换其整个 config）。

## 已知限制与后续工作

- 选人 UI（管理页与选择器）延后；数据与门面先行。
- 核心对话 hero 的 preset 槽位是 `single`，会话内换人需要改核心 slot 契约，不在
  本插件范围。
- 本插件上线前创建的历史会话没有绑定，继续以部署人格运行；对它们 `personOf`
  返回 `null`。
