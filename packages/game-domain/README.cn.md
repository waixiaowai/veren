# @veren/game-domain

可玩游戏的**纯规则**。每个函数都是确定性的：不碰宿主、存储或模型，同样的输入永远得到同样的整数，
每条规则都能被测试钉住。

规则来自 [`docs/economy/game-economy.md`](../../docs/economy/game-economy.md)：属性是带固定上下界的
公开整数；劳动消耗精力、休息恢复；熟练度收益递减；信用是交付事实的记录（不可购买）；装备按槽位计数并带
耐久；配方输入输出明确；工作资格与结果是固定规则，不是模型判断。

## 它拥有什么

| 单元 | 职责 |
| --- | --- |
| `attributes` | 上下界、截断、精力消耗/恢复、心情/信用增量 |
| `proficiency` | 收益递减的熟练度、技能前置与学习 |
| `credit` | 具体信用事实、信用档、工作的信用下限 |
| `equipment` | 四个槽位、每槽一件、耐久、效率、维护 |
| `recipes` | 输入输出确定；失败只消耗配方列出的材料 |
| `work` | 资格（精力、信用下限）、固定报酬与熟练度结果 |

## 何时使用

宿主侧包（`@veren/game-kernel`、`@veren/game-runner` 以及将来的角色服务）需要游戏规则但不想要数据库连接时，
依赖本包。

```ts
import { canTakeWork, resolveWork, type WorkOffer, type CharacterState } from '@veren/game-domain'
```

## 边界

本包不持久化角色、不调度工作、不调用模型、不移动 VC。这些属于内核/运行器与后续经济切片。
