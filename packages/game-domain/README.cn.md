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
| `plan` | 一次运行的步骤、token 预算与被拒清单，由职业、技能与已装备资产推导 |
| `skills` | 可观察的分档表：等级追加方法步骤、提高预算并解锁内容检查 |
| `plugins` | 装备到插件的绑定表：每种能力点名一个互不相同的 DSH 工具包、其工具与版本区间 |

## 插件作者经济（附加式）

插件作者经济的规则是附加在旧装备切片之上的，分两个模块：

| 单元 | 职责 |
| --- | --- |
| `plugin-economy` | 商品词汇（`ToolRef`、`SkillSpec`、`PermissionSpec`、`OfferVersionSpec`、`OfferPolicy`、`PluginOffer`、`LicenseGrant`、`TrialLimits`）、`validateOffer`、`trialLimits`、`upgradeOptions`，以及出生工具表 `baseTools` / `HOST_BASE_TOOLS` |
| `plugin-plan` | `planFor` → `ExecutionPlanV2`：出生工具 ∪ 已授权工具、职业步骤 ∪ 技能步骤、验收 ∪ 技能检查、累加的预算加成、`risk:<skillId>` 与顺序无关的指纹 |

需要知道的语义：

- `baseTools(preset)` 返回某预设的出生工具；未知预设回退到最窄的 `standard` 集合，因此绝不获得额外能力。
- `validateOffer(offer, version, registeredTools?)` 返回版本不可公开的原因（缺作者、作者未认证、价格非正、缺兼容、
  出售出生工具、权限未声明、工具未注册）；只有空列表才可公开。
- `trialLimits(policy, version)` 返回 token/分钟上限、`trial-restricted` 工作区，以及白名单
  `声明工具 − TRIAL_DENIED_TOOLS`。
- `upgradeOptions(licenses, versions)` 遵循 SemVer：同主版本迁移免费、跨主版本需新购、下架绝不收回授权。
- `SkillSpec.budgetBonusBp` 是累加到基础预算上的加成基点，不是旧 `SkillRule.budgetBp` 那种绝对值档位。

```ts
import { planFor, validateOffer, type PlanInputV2 } from '@veren/game-domain'
```

## 何时使用

宿主侧包（`@veren/game-kernel`、`@veren/game-runner` 以及将来的角色服务）需要游戏规则但不想要数据库连接时，
依赖本包。

```ts
import { canTakeWork, resolveWork, type WorkOffer, type CharacterState } from '@veren/game-domain'
```

## 边界

本包不持久化角色、不调度工作、不调用模型、不移动 VC。这些属于内核/运行器与后续经济切片。
