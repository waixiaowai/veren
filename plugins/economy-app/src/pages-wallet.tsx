/** @jsxRuntime automatic @jsxImportSource @veren/prompt-core */
/**
 * 钱包页（P-WALLET）：流水、token 成本、拨款与额度；VC 与 token 两类限额分开。
 * The wallet page (P-WALLET): flows, token cost, funding and allowances with the
 * VC and token limits kept apart.
 * @module @veren/economy-app/pages-wallet
 */
import type { ComponentPageMeta, PageFC } from '@veren/prompt-page'
import { WALLET_URL } from './definition.ts'
import { PageFrame } from './page-frame.tsx'
import { requireRuntime, scheduleFirstScreen, scopeOf } from './runtime.ts'
import { WALLET_TOOLS, toolOf } from './tools.ts'
import type { ToolPorts } from './types.ts'
import { walletText } from './views-wallet.ts'

/** 钱包页组件体（一次性渲染）/ the wallet body */
export const WalletPage: PageFC = (props, agent) => {
  const runtime = requireRuntime()
  const scope = scopeOf(props)
  const ports: ToolPorts = { runtime, scope }
  for (const local of WALLET_TOOLS) agent.ctx.tools.register(toolOf(local, ports))
  scheduleFirstScreen(agent, 'economy:wallet:first-screen', scope, async () => await walletText(runtime, scope.actor))
  return (
    <PageFrame
      title="钱包 / Wallet"
      summary="查看 VC 余额、用户额度与模型 token 用量；VC 与 token 两类限额独立、互不折算。"
      tools={WALLET_TOOLS}
      notes={[
        'get_budget 读取余额、两类额度与用量：未报告写"未报告"，绝不伪记为零',
        'set_allowance 以本页授权用户身份给某人设 VC 与 token 两类上限（超过阈值需用户批准）',
        'fund_person 从本页主体账户拨款给某人；付款人固定是页面主体，模型不能指定付款人',
      ]}
      actor={scope.actor}
      requiresActor
    />
  )
}

/** 钱包页契约面 / the wallet page's contract face */
export const WalletMeta: ComponentPageMeta = {
  name: 'wallet',
  url: WALLET_URL,
  description: '钱包：VC 余额、VC 与 token 两类额度、模型用量与已发布参数',
  writes: true,
  instructions: '这是钱包页。首屏以一条消息送达：VC 可用与托管、用户额度（未设置如实说自筹）、本周期 token 四桶用量'
    + '（提供方未报告就写未报告，不伪记零）与已发布参数。'
    + '读预算用 economy__get_budget；设额度用 economy__set_allowance（VC 上限与 token 上限分开填，超过阈值需批准）；'
    + '拨款用 economy__fund_person（从本页主体账户转给目标人，幂等键去重）；记录用量用 economy__record_usage'
    + '（reported=false 表示提供方未报告）。'
    + '不能替别人设额度或指定付款人：授权用户 = 页面主体。超额会以 ECON_ALLOWANCE_EXCEEDED / ECON_TOKEN_BUDGET_EXCEEDED 拒绝，'
    + '需要用户批准时返回 ECON_USER_APPROVAL_REQUIRED，不先行扣款。'
    + '主体来自 URL 查询串 personId/controllerId；缺主体即整页 unavailable。'
    + '四态：ready 数据行；unavailable 主体缺失或用量未报告；failed 给原因。',
  instanceTitle: () => '钱包',
}
