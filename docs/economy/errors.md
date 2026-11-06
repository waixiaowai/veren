---
title: 错误码
description: 全局稳定错误、可重试性与用户恢复动作。
sidebar:
  order: 16
  label: 错误码
draft: false
lastUpdated: 2026-11-06
---

## 1. Codes

| 错误码 | 触发条件 | 可重试 | 用户文案与恢复 |
| --- | --- | --- | --- |
| `ECON_INSUFFICIENT_FUNDS` | 可用余额不足 | 否 | 余额不足；补充预算或降低金额 |
| `ECON_AMOUNT_INVALID` | 零、负数、小数或溢出 | 否 | 输入正整数 VC |
| `ECON_HOLD_CONFLICT` | 托管已结算、释放或金额不同 | 否 | 资金状态已变化；刷新查看最新结果 |
| `ECON_STATE_CONFLICT` | 非法状态转移 | 否 | 当前状态不允许该操作 |
| `ECON_NOT_CLAIMANT` | 非当前接取者交付 | 否 | 只有当前接取者能提交 |
| `ECON_PRICE_STALE` | 报价过期或商品改价 | 是 | 价格已更新；确认新报价 |
| `ECON_LICENSE_INACTIVE` | 授权失效、下架或撤销 | 否 | 该版本不可装配；查看可用版本 |
| `ECON_USES_EXHAUSTED` | 次数型道具已用完 | 否 | 使用次数已用完；购买新额度 |
| `ECON_DEPENDENCY_MISSING` | 技能依赖道具缺失 | 否 | 先取得所列道具授权 |
| `ECON_ALLOWANCE_EXCEEDED` | 超用户 VC 限额 | 否 | 请求用户提高额度或降低金额 |
| `ECON_TOKEN_BUDGET_EXCEEDED` | 超模型 token 限额 | 否 | 调整 token 预算或停止新请求 |
| `ECON_USER_APPROVAL_REQUIRED` | 需要用户批准 | 否 | 等待用户批准，不会先行扣款 |
| `ECON_CONFLICT_OF_INTEREST` | 自审或关联裁决 | 否 | 请选择无利益关系的审核者 |
| `ECON_CRAFT_INVALID` | 产物、依赖或证据不完整 | 否 | 补齐标记的测试与声明 |
| `ECON_FORBIDDEN` | 越权或跨主体访问 | 否 | 没有权限；返回自己的资产 |
| `ECON_IDENTITY_REQUIRED` | 请求没有携带执行主体身份 | 否 | 补全人 id 与控制主体 id，或从已知主体中选择 |
| `ECON_QUERY_INVALID` | 筛选或游标无效 | 否 | 清除无效筛选后重试 |
| `ECON_REASON_REQUIRED` | 风险处置没有原因 | 否 | 填写可审计的处置原因 |
| `ECON_STORAGE_UNAVAILABLE` | 持久化写面不可用 | 是 | 暂未提交；稍后以原请求键重试 |
| `ECON_RECOVERY_REQUIRED` | 订单或结算待恢复 | 是 | 系统正在恢复，勿创建新订单 |
| `ECON_TRIAL_BUDGET_EXCEEDED` | 候选试验达到预设损失上限 | 否 | 停止试验；保留证据与原默认 |
| `ECON_EVIDENCE_INCOMPARABLE` | 环境、验收或成本证据不可比 | 否 | 建立新生态位或补充证据，不宣称进步 |
| `ECON_CONNECTOR_SCOPE_DENIED` | 外部访问越权或缺少人工批准 | 否 | 缩小范围或请求批准，不自动重试扩权 |

## 2. Semantics

可重试只表示能以同一幂等键再次请求，不代表换键重试。所有失败响应含 `code`、人读 `message` 和受限机器字段；敏感余额、账号与内部堆栈不进入公共错误。
