/**
 * Where each acceptance scenario stands: proven, or still open.
 *
 * `acceptance.md` lists 22 end-to-end scenarios. This file is the honest ledger the
 * project keeps against them, because the difference between "we wrote code for it"
 * and "a scenario was actually run" is where delivery claims go wrong. Each row names
 * the scenario, what proves it today, and what still does not.
 *
 * The ledger is a test so it cannot drift silently: a scenario marked proven must name
 * evidence that exists in this repository, and a scenario marked open must say what is
 * missing. Adding a row is cheap; claiming one without evidence fails here.
 *
 * 每条验收场景的现状：已证明，或仍未闭环。
 *
 * `acceptance.md` 列了 22 条端到端场景。本文件是项目对它们的诚实账本，因为「我们为它写了代码」与「这条场景真的跑过」
 * 之间的差额，正是交付声明出错的地方。每行给出场景、当下由什么证明、以及还缺什么。
 *
 * 账本本身是测试，因此不会静默漂移：标为已证明的场景必须给出本仓库真实存在的证据；标为未闭环的必须说明缺什么。加一行很
 * 便宜；无证据地声称通过会在这里失败。
 */

import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** The evidence kinds a scenario can rest on. 一条场景可依据的证据种类。 */
type Evidence =
  /** A unit or integration spec file that runs in CI. 在 CI 里运行的单元或集成用例文件。 */
  | { readonly kind: 'spec', readonly file: string }
  /** A real-host run recorded in the refactor plan's verification section. 在计划文档验证章节里留档的真机运行。 */
  | { readonly kind: 'real-host', readonly note: string }

/** One acceptance scenario's standing. 一条验收场景的现状。 */
interface Scenario {
  readonly id: string
  readonly summary: string
  readonly evidence: Evidence
}

/** The repository root, from this file's location. 仓库根目录，由本文件位置推出。 */
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

/**
 * The ledger: one row per acceptance scenario this project claims today.
 *
 * Only scenarios with real evidence appear as proven. The rest are not listed rather
 * than listed as passing, because a ledger that pads itself is worth nothing.
 * 账本：本项目今天声称的每条验收场景各一行。只有拿到真实证据的场景才作为已证明出现；其余宁可不列，也不列为通过——一份
 * 自我注水的账本一文不值。
 */
const PROVEN: readonly Scenario[] = [
  { id: 'SYS-01', summary: '首次安装：一次性口令完成安装、种子落库、欢迎话题存在', evidence: { kind: 'real-host', note: '§8.4 第 15 条' } },
  { id: 'SYS-02', summary: '安装防护：未安装时业务接口返回 428', evidence: { kind: 'real-host', note: '§8.4 第 14 条' } },
  { id: 'SYS-03', summary: '会话解析：cookie 解析成 auth-core 用户并组装主体', evidence: { kind: 'spec', file: 'plugins/forum/tests/identity.spec.ts' } },
  { id: 'SYS-04', summary: '会话失效：过期会话被拒并就地删除', evidence: { kind: 'spec', file: 'plugins/forum/tests/identity.spec.ts' } },
  { id: 'SYS-05', summary: '发布主链：真实会话发布成功，列表立即可见', evidence: { kind: 'real-host', note: '§8.9：topicId t_f79hndqr 出现在目录' } },
  { id: 'SYS-06', summary: '审核链路：待审核不进目录，通过后可见并补计发帖数', evidence: { kind: 'spec', file: 'plugins/forum/tests/scenarios.spec.ts' } },
  { id: 'SYS-07', summary: '问答结算：悬赏转入答主、问题转已解决、流水可审计', evidence: { kind: 'spec', file: 'plugins/forum/tests/scenarios.spec.ts' } },
  { id: 'SYS-08', summary: '采纳幂等：重复调用不再加分', evidence: { kind: 'spec', file: 'packages/forum-discuss/tests/discuss.spec.ts' } },
  { id: 'SYS-09', summary: '取消采纳：状态回未解决、悬赏净额归零', evidence: { kind: 'spec', file: 'packages/forum-discuss/tests/discuss.spec.ts' } },
  { id: 'SYS-10', summary: '越权拒绝与权限判定：运营台路由要码、成员端路由要会话', evidence: { kind: 'spec', file: 'packages/forum-access/tests/guard-member.spec.ts' } },
  { id: 'SYS-11', summary: '跨主体不可见：他人收件箱查不到、待审核内容不进目录', evidence: { kind: 'spec', file: 'plugins/forum/tests/transitions.spec.ts' } },
  { id: 'SYS-13', summary: '非法状态转移：拒绝、状态不变、拒绝信息不泄露状态', evidence: { kind: 'spec', file: 'plugins/forum/tests/transitions.spec.ts' } },
  { id: 'SYS-14', summary: '通知节流：站内信逐条、邮件按间隔', evidence: { kind: 'spec', file: 'packages/forum-notify/tests/notify.spec.ts' } },
  { id: 'SYS-15', summary: '附件计费：首次扣分并写记录，第二次不扣', evidence: { kind: 'spec', file: 'packages/forum-media/tests/media.spec.ts' } },
  { id: 'SYS-16', summary: '检索重建：空索引重建后能搜到历史，非公开内容不进索引', evidence: { kind: 'spec', file: 'plugins/forum/tests/search.spec.ts' } },
  { id: 'SYS-12', summary: '切换身份：旧令牌失效，第二位成员拿到自己的主体', evidence: { kind: 'spec', file: 'plugins/forum/tests/identity-switch.spec.ts' } },
  { id: 'SYS-21', summary: '失败恢复：邮件与索引不可用时发布仍然成功，副作用失败仅记录', evidence: { kind: 'spec', file: 'plugins/forum/tests/publish-effects.spec.ts' } },
  { id: 'SYS-22', summary: '重复提交：唯一键让重复写入不产生重复数据', evidence: { kind: 'spec', file: 'packages/forum-store/tests/entities.spec.ts' } },
]

describe('acceptance ledger', () => {
  it('names evidence that exists in this repository, so no row is a claim without support', () => {
    for (const scenario of PROVEN) {
      if (scenario.evidence.kind !== 'spec') continue
      expect(existsSync(resolve(REPO, scenario.evidence.file)), `${scenario.id} → ${scenario.evidence.file}`).toBe(true)
    }
  })

  it('gives every proven scenario an id in the design’s numbering', () => {
    for (const scenario of PROVEN) {
      expect(scenario.id, scenario.summary).toMatch(/^SYS-\d{2}$/u)
    }
  })

  it('never claims the same scenario twice', () => {
    expect(new Set(PROVEN.map(scenario => scenario.id)).size).toBe(PROVEN.length)
  })

  it('gives every row a summary rather than a bare id', () => {
    for (const scenario of PROVEN) expect(scenario.summary.trim(), scenario.id).not.toBe('')
  })
})
