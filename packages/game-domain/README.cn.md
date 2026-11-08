# @veren/game-domain

可玩游戏的**纯规则**。每个函数都是确定性的：不碰宿主、存储或模型，同样的输入永远得到同样的整数，
每条规则都能被测试钉住。

规则来自 [`docs/economy/game-economy.md`](../../docs/economy/game-economy.md) 及其实现契约
[`docs/economy/plugin-economy.md`](../../docs/economy/plugin-economy.md)：属性是带固定上下界的公开整数；
劳动消耗精力、休息恢复；熟练度收益递减；信用是交付事实的记录（不可购买）；工作资格与结果是固定规则，
不是模型判断；插件作者经济决定一次运行可用什么——出生工具、已授权插件工具、技能、试用与升级。

## 它拥有什么

| 单元 | 职责 |
| --- | --- |
| `attributes` | 上下界、截断、精力消耗/恢复、心情/信用增量 |
| `proficiency` | 收益递减的熟练度增长与公开等级 |
| `credit` | 具体信用事实、信用档、工作的信用下限 |
| `work` | 资格（精力、信用下限）、固定报酬与熟练度结果 |
| `types` | 公开词汇：角色状态、属性、已学技能、工作报价 |
| `hash` | 计划与幂等键的稳定指纹 |

## 插件作者经济

| 单元 | 职责 |
| --- | --- |
| `plugin-economy` | 商品词汇（`ToolRef`、`SkillSpec`、`PermissionSpec`、`OfferVersionSpec`、`OfferPolicy`、`PluginOffer`、`LicenseGrant`、`TrialLimits`）、`validateOffer`、`trialLimits`，以及出生工具表 `baseTools` / `HOST_BASE_TOOLS` |
| `plugin-plan` | `planFor` → `ExecutionPlanV2`：出生工具 ∪ 已授权工具、职业步骤 ∪ 技能步骤、验收 ∪ 技能检查、累加的预算加成、`risk:<skillId>` 与顺序无关的指纹；另含职业基线 `PROFESSION_STEPS` / `baseSteps` 与 `TOKENS_PER_FOCUS` |
| `plugin-upgrade` | `upgradeOptions`：授权持有者可迁移到哪个更新版本、依据是什么，以及下架绝不收回授权 |
| `plugin-snapshot` | `PackageSnapshot` / `PackageFileFact`、`contentHashOf` 与 `snapshotMatches`：已授权运行在加载前校验的不可变内容身份 |
| `plugin-testcase` | `AssertionExpect` / `TestCaseAssertion`（`tool-result` / `file` / `host-fact`）、`parseAssertions`、`assertionsAreMachineCheckable` 与 `evaluateExpect` |
| `plugin-studio` | `StudioLicenseGrant` / `StudioMembership` 与 `effectiveStudioGrants`：成员可用的、仍生效的共享授权及其来源 |

需要知道的语义：

- `baseTools(preset)` 返回某预设的出生工具；未知预设回退到最窄的 `standard` 集合，因此绝不获得额外能力。
- `validateOffer(offer, version, registeredTools?)` 返回版本不可公开的原因（缺作者、作者未认证、价格非正、
  缺兼容、出售出生工具、权限未声明、工具未注册）；只有空列表才可公开。
- `trialLimits(policy, version)` 返回 token/分钟上限、`trial-restricted` 工作区，以及白名单
  `声明工具 − TRIAL_DENIED_TOOLS`。
- `upgradeOptions(licenses, versions)` 遵循 SemVer：同主版本迁移免费、跨主版本需新购、下架绝不收回授权。
- `SkillSpec.budgetBonusBp` 是累加到基础预算上的加成基点。
- 快照哈希按路径顺序覆盖 `${path}\0${sha256}\n`，因此文件顺序无关，任何内容变化都会改变哈希。
- `parseAssertions` 是严格的：未知 kind、缺字段、非法正则或空期望都会以稳定前缀 `invalid-assertions` 拒绝；
  什么都不检查的 `file` 断言不算机器可检。
- 工作室授权只在授权仍 active 且此人当前仍是成员时生效；它带 `sharedFrom` 来源，绝不会变成个人授权。

```ts
import { planFor, validateOffer, type PlanInputV2 } from '@veren/game-domain'
```

## 何时使用

宿主侧包（`@veren/game-kernel`、`@veren/game-runner` 与 `@veren/game-character`）需要游戏规则但不想要
数据库连接时，依赖本包。

```ts
import { canTakeWork, resolveWork, planFor, type WorkOffer, type PlanInputV2 } from '@veren/game-domain'
```

## 边界

本包不持久化角色、不调度工作、不调用模型、不移动 VC。这些属于内核/运行器与角色服务。
