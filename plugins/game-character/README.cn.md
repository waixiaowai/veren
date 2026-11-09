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

## 已发布版本快照

`game_plugin_snapshot` 为每个已发布商品版本记录一份不可变、按内容寻址的副本：`(offer_name, version)` 唯一，
保存每个文件的 sha256，启动迁移建表并加一条拒绝任何 UPDATE 的触发器。
`ensureSnapshot(offer, version)` 从角色插件被加载时所在的宿主 profile（`ctx.baseUrl`）解析包，清单名称或版本
不一致即拒绝（`GAME_SNAPSHOT_UNAVAILABLE`），把 `package.json` 与 `dist/**`、`lib/**` 拷进 `snapshotDir`
（默认 `<dirname(databaseFile)>/plugin-snapshots`），对每个拷贝字节求哈希，并把入口模块定位在副本内。每个快照
根还带一条加载基础设施 `node_modules`：默认是宿主 profile `node_modules` 的 junction；当包是 link 安装时，则
退化为 profile 镜像并补上该包自己的依赖——因此运行器可以 `import(entryLocator)` 且模块内的裸 import 能解析；
该条目不在哈希文件集合内，内容身份仍只覆盖已发布字节。相同字节
幂等；源变化或副本损坏为 `GAME_SNAPSHOT_CONFLICT`。发布版本先抓取快照，因此抓取失败不会写入版本行。运行器经
`ctx.gameCharacter.plugins.{ensureSnapshot,snapshotOf,snapshotsOf}` 读取该端口，商品详情与作者工作台以只读
方式展示每个版本的 `contentHash`。

## 工作室共享插件授权

`game_studio_license` 为每个 `(studio_id, offer_name, version)` 记录一条共享（唯一索引
`game_studio_license_combo_uq`）；早于共享功能的数据库由启动迁移补建该表。拥有某个精确版本的成员可把它共享给
自己所属的工作室，之后每位在岗成员的有效授权都包含该版本并带 `sharedFrom: {studioId, grantId, sourceLicenseId}`；
离开工作室或撤销后它从下一次运行消失，历史行保留。路由：

| 路由 | 含义 |
| --- | --- |
| `POST /studios/:id/licenses` | body `{offer, version, requestId}`；执行者必须拥有该个人授权且是工作室成员/所有者；按组合幂等，已撤销组合返回 `GAME_CONFLICT` |
| `POST /studios/:id/licenses/:grantId/revoke` | body `{requestId}`；授权所有者或工作室所有者把 `status` 改为 `revoked`，幂等且历史保留 |
| `GET /studios/:id/licenses` | 成员与 operator 可读全部共享及其状态与时间 |
| `POST /studios/:id/leave` | body `{requestId}`；成员本人幂等离开（工作室所有者不能离开） |
| `POST /studios/:id/members/:personId/remove` | body `{requestId}`；工作室所有者幂等移除成员 |

共享、撤销与离开都写 journal（`game_write_journal`），因此重试会重放首次结果，而不是写入第二条共享。

## 测试案例创建路由

`POST /testcases` 会把 body 里可选的 `assertions`（数组或 JSON 字符串）转发进案例命令：带可机器校验的断言列表时
存储 `assertions_json` 且 `manual=0`；不带断言的案例保持 `needs-review`、`manual=1`。
