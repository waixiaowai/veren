# @veren/game-character

可玩游戏的持久角色：每个 `agent-person` 一行，另有按职业的熟练度、已学技能与已拥有装备。每次写入都应用
[`@veren/game-domain`](../game-domain) 规则，因此休息、完成工作、装备与维护都会在一个事务里改动真实行。

## 它拥有什么

| 表 | 含义 |
| --- | --- |
| `game_characters` | 人 id、名字、职业、精力、专注、信用、心情 |
| `game_proficiency` | 每人每职业的熟练度 |
| `game_skills` | 已学技能 id 与等级 |
| `game_equipment` | 已拥有装备、槽位、安装引用、耐久 |

`CharacterBook` 是唯一写入者：`create`、`read`、`rest`、`applyWork`、`equipItem`、`maintainItem`。
`GameCharacterService` 把它暴露为 `ctx.gameCharacter`：共享数据源已带这些表时直接复用，否则打开
`game-character.sqlite`（按 `DSH_HOME` 解析）。

## 边界

不调度、不调用模型、不移动 VC。角色数值是游戏状态；经济切片会单独读取并支付。
