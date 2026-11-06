---
title: 真人试运行包与记录表
description: UT-1 至 UT-5 的播种夹具、主持脚本、记录表与阈值判定口径。
sidebar:
  order: 24
  label: 试运行包
draft: false
lastUpdated: 2026-11-06
---

## 1. 这个包解决什么

AC-08 至 AC-11 的阈值（完成率 ≥90%、核心任务平均错误 ≤1、SEQ ≥5.5）只能来自真人试运行。为了不让主持者先花一小时准备账户、资金与示例对象，本包用一条命令播种出完整起点，并给出可复制的任务卡与记录表。

包已就绪并有自动化证据：

- 播种逻辑：`plugins/economy/scripts/trial-seed.mjs`（纯 JS，命令行与用例共用同一条路径）。
- 命令行：`plugins/economy/scripts/seed-trial.mjs`，向稳定节点的 `economy.sqlite` 播种，并把试跑包写成 `usability-trial-pack.json`；重复运行会核对后复用同一包。
- 前提与可完成性：`plugins/economy/tests/usability-trial.spec.ts` 断言每个核心任务都从可达状态开始、UT-2 能从播种状态走完到 `paid`，以及已用过的包会被判定为不可用。
- 真机演练：在稳定节点面板里设置 `trial_alice` 后点「以当前主体打开任务页」，页面会话正确显示播种出的「UT-2 可接取的任务」与 `单次上限 200 VC / 模型 token 上限 200000`，页面无报错——主持者按本页流程即可开始试跑。

## 2. 播种与启动

在稳定测试节点上按顺序执行（宿主停止时播种，单写者更容易推理）：

```bash
# 1. 播种（也可先停掉 Web 宿主再跑）
$env:DSH_HOME='C:\Users\imeep\Documents\cursour\deepseek\.dsh'
node plugins/economy/scripts/seed-trial.mjs

# 2. 起宿主（固定入口见 AGENTS.md「稳定测试节点」一节）
$env:DSH_HOME='C:\Users\imeep\Documents\cursour\deepseek\.dsh'
pnpm --dir deepseek\deepseek-harness dsh web --port 3080 --no-open
```

播种会打印参与者、页面 URL、任务 id 与目录条目 id，并写入 `deepseek\.dsh\usability-trial-pack.json`。

**重复运行的行为**：再次执行同一命令时，CLI 先读回试跑包并核对每个播种对象仍在起点状态；整个包仍可用就直接复用（打印 `trial pack reused`，不产生重复行）。一旦某条任务已被试跑走完，包不再可用，重播种会因业务键重复而失败——此时在测试节点上删掉 `deepseek\.dsh\economy.sqlite` 与 `usability-trial-pack.json` 后重新播种即可（正式环境不适用，试跑只用稳定测试节点）。`--fresh` 跳过复用检查直接播种，仅用于已清理过的库。

## 3. 播种出的起点

| 主体 | 起点 |
| --- | --- |
| `trial_user` | 已领初始资金；对 `trial_alice` 的 VC 上限 200、token 上限 200000、单笔 60 以上需人工批准；已拔 300 VC |
| `trial_alice` | 上文预算的接收人；发布了两条任务（公开 40 VC、已被接取 20 VC）；有一张草稿生产单 |
| `trial_bob` | 接取者与买家；有一条待交付任务 |
| `trial_carol` | 独立审核者与卖家；有一条已审核通过、按次数授权的工具条目 |

页面入口（把打印出的实际 URL 交给测试者）：

| 用途 | URL |
| --- | --- |
| 面板 | `/`（侧栏「经济」） |
| UT-1/UT-2 任务 | `/apps/economy/quests/?personId=trial_alice&controllerId=trial_ctrl_alice` |
| UT-3 市场 | `/apps/economy/market/?personId=trial_bob&controllerId=trial_ctrl_bob` |
| UT-4 生产 | `/apps/economy/craft/?personId=trial_alice&controllerId=trial_ctrl_alice` |
| UT-5 预算 | `/apps/economy/wallet/?personId=trial_alice&controllerId=trial_ctrl_alice` |

## 4. 主持脚本

1. 说明这是产品测试，不是测试人；没有标准答案，遇到犹豫正是要记录的地方。
2. 请对方边做边说出想法（think-aloud），主持者只回应「请按你理解继续」。
3. 先做一次练习任务（打开钱包并说出余额来源，不计分），再依次做 UT-1 至 UT-5。
4. 每张任务卡只给起点 URL 与目标；不给步骤。卡住 2 分钟再给最小提示，并把提示记为一次求助。
5. 每张卡结束问三句：哪里让你犹豫？你当时以为会发生什么？如果重做会怎么点？
6. 结束前用一句话问 SEQ：「这组任务整体有多容易？1 非常难，7 非常容易」（七分制）。

## 5. 任务卡

| 编号 | 起点 | 目标（只说这一句） | 成功终态 | 常见误路 |
| --- | --- | --- | --- | --- |
| UT-1 发布有偿任务 | 任务页 | 「发布一条奖励 40 VC 的新任务，发布前让我看到钱会被冻住」 | 余额里 40 VC 处于冻结、任务出现在列表 | 余额不足仍公开、重复发布两条 |
| UT-2 交付并获奖励 | 任务页（`trial_bob`） | 「把已接取的那条任务交付，然后切换到审核方验收」 | 验收后 `trial_bob` 收到一次 20 VC | 未验收就付款、重复付款 |
| UT-3 购买能力 | 市场页（`trial_bob`） | 「买下那条按次数授权的工具，确认总价与剩余次数」 | 固定版本授权进入库存、剩余 3 次 | 报价变化未确认、付款无权利 |
| UT-4 开发并上架 | 生产页（`trial_alice`） | 「把草稿生产单推进到审核通过并上架」 | 审核通过的版本出现在市场 | 缺证据上架、拒绝后草稿丢失 |
| UT-5 控制智能体预算 | 钱包页（`trial_alice`） | 「把单次 VC 上限改到 50，再解释超过上限的动作会怎样」 | 新额度生效、超额动作被拒且不扣款 | 智能体自行提额、把 token 当 VC |

## 6. 记录表

每名用户每任务一行，保存为 CSV（首行是表头，`seq` 只在每人第一行填一次）：

```csv
user,task,completed,errors,seq
U1,UT-1,1,0,6
U1,UT-2,1,0,
U1,UT-3,1,0,
U1,UT-4,1,0,
U1,UT-5,1,0,
```

`completed` 用 1/0；`errors` 是该任务的误路或错误操作次数；`seq` 是七分制整体评分。原始行直接保存，不改写、不合并。

汇总与判定用同一条命令，不手算：

```bash
node plugins/economy/scripts/trial-report-cli.mjs records.csv
```

它输出逐用户完成率、平均错误、SEQ 与结论，并把可直接粘贴进 `review.md` §8 的 Markdown 表打印出来；退出码 0 = `pass`、2 = `fail`、3 = `partial`（不足五人或缺核心任务），便于脚本门禁。实现与阈值口径在 `plugins/economy/scripts/trial-report.mjs`，用例 `plugins/economy/tests/trial-report.spec.ts`。

判定口径：

- 完成率 = 成功任务数 ÷（5 名用户 × 5 个核心任务），目标 ≥90%。
- 平均错误 = 全部任务错误数 ÷ 核心任务总数，目标 ≤1。
- SEQ = 七分制均值，目标 ≥5.5。
- 不足 5 名用户或缺任一核心任务时结论为 `partial`，不写成达标。

## 7. 结果回填

- 汇总命令输出的 Markdown 表追加到 [校验记录](./review/) 新增的「真人试运行记录」一节，保留原始 CSV 行，不合并、不改写。
- 用首测结果校准 [可用性检查与经济指标](./usability/) §2 的阈值：先写实测值，再写是否维持原目标。
- 若发现路径变长或决定事实消失，先修产品与结构面用例，再安排复测；不修改记录数据。

## 8. 边界

- 试跑数据只写稳定测试节点，不写 `~/.dsh`，不写正式环境。
- 记录里不出现真实姓名、邮箱等个人信息，用 U1…U5。
- 不预填任何阈值数据；没有真人数据就没有 AC-08 至 AC-11 的达标结论。
