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

## 归属入口（0.2.0 起）

按归属给持久数据分键的插件不自己读会话绑定，而是调用 `ownerOf(sessionId)`——全仓库唯一的
归属入口。它返回会话所绑定之人的规范 `person:<personId>` 归属引用；对未绑定的会话
**拒绝**并给出 `AGENT_PERSON_UNBOUND`，而不是返回 null。归属没有匿名形态，因此没有可
回退的默认值——尤其绝不是职业预设。

契约只导出一次、由消费方共用，绝不重抄：

- `AGENT_PERSON_SERVICE`——消费方解析门面所用的服务键。
- `PERSON_OWNER_PREFIX`（`person:`）——唯一可写的归属命名空间。
- `personOwnerRef(personId)`——拼出规范的 `person:<id>` 引用。
- `AGENT_PERSON_UNBOUND`——`ownerOf` 的稳定拒绝码。

`@veren/notebook` 是第一个消费方：它的工具经 `ownerOf` 解析调用者归属，服务缺席或会话
未绑人时以 `notebook/no_person` 拒绝。按归属给数据分键却不组合本插件的部署不是合法配置。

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
const who = await persons.personOf('session-1');  // 绑定的人视图；未绑为 null
const owner = await persons.ownerOf('session-1'); // 'person:<id>'——归属入口
```

`personOf` 回答「这里绑了谁（如果绑了）」；`ownerOf` 回答「本会话的数据可以写给谁」，没有
人就拒绝。错误结构化：`AGENT_PERSON_NOT_FOUND`、`AGENT_PERSON_INVALID`、
`AGENT_PERSON_DEPARTED`、`AGENT_PERSON_PROFESSION_UNKNOWN`、
`AGENT_PERSON_ALREADY_STARTED`、`AGENT_PERSON_UNBOUND`。

## 安装

装组合包，不装成员插件：

```sh
dsh plugin --profile web add <path>/plugins/agent-person-bundle
```

组合包以默认策略插入主机插件与其管理页；profile 可按 id 覆盖 `agent-person` 行（覆盖一行
会替换其整个 config）。

## 已知限制与后续工作

- 人管理页作为 `@veren/agent-person-ui` 随组合包发布；会话内选人器仍然延后。
- 核心对话 hero 的 preset 槽位是 `single`，会话内换人需要改核心 slot 契约，不在
  本插件范围。
- 本插件上线前创建的历史会话没有绑定，继续以部署人格运行；对它们 `personOf` 返回 `null`，
  `ownerOf` 以 `AGENT_PERSON_UNBOUND` 拒绝——这正是按归属分键的消费方必须把「没有人」
  当成一等状态的原因。
