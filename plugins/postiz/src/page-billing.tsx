/** @jsxRuntime automatic @jsxImportSource @veren/prompt-core */
/**
 * 账单页（billing 档，`/apps/postiz/billing`）：只读的套餐、配额与用量。
 * 本部署没有支付方密钥，因此按 billing.md P4 走自建语义——档位呈现为最高档、配额放行；
 * 有支付方的部署把 `billing.mode` 配成 `configured` 即可回到按档位判定。
 * The billing page (the billing archetype): the read-only plan, quotas and usage.
 * This deployment has no payment credentials, so it follows billing.md P4's
 * self-hosted semantics — the highest tier is reported and quotas are waived; a
 * deployment with a payment provider sets `billing.mode: configured` to restore
 * tiered enforcement.
 * @module @veren/postiz/page-billing
 */
import type { ComponentPageMeta, PageFC } from '@veren/prompt-page'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { followupText, pageLink, requireRuntime, URL_PREFIX } from './pages.ts'

/** 首屏生命周期：配额与用量随消息送达 / the first screen: the quotas and usage ride the message */
async function billingFirstScreen(agent: Agent): Promise<() => Promise<void>> {
  const quota = requireRuntime().store.quota()
  followupText(agent, ['[postiz] 账单页已打开（只读）/ the billing page is open (read-only)',
    `档位 ${quota.plan}：渠道 ${quota.channelUsed}/${quota.channelLimit}，本周期生成候选 ${quota.aiUsed}/${quota.aiLimit}`,
    '本部署没有支付方密钥 → 自建语义（P4）：档位呈现最高档、配额放行；要按档位判定就把 billing.mode 配成 configured。',
    pageLink('billing')].join('\n'))
  return async () => undefined
}

/** 账单页组件体 / the billing page's body */
export const BillingPage: PageFC = (_props, agent) => {
  agent.ctx.effect(() => billingFirstScreen(agent), 'postiz:billing-first-screen')
  const quota = requireRuntime().store.quota()
  return (
    <>
      <h1>内容排期发布 · 账单</h1>
      <p>只读页：套餐档位、渠道配额、生成用量。订阅与支付由宿主或外部计费方负责，本应用不改账。</p>
      <ul>
        <li>档位：{quota.plan}</li>
        <li>渠道配额：{quota.channelUsed}/{quota.channelLimit}</li>
        <li>本周期生成候选：{quota.aiUsed}/{quota.aiLimit}</li>
      </ul>
      <p>配额不足时的变更是外部动作：升级档位或等下个周期；已排期的内容不受配额变化影响。</p>
    </>
  )
}

export const BillingMeta: ComponentPageMeta = {
  name: 'billing',
  url: `${URL_PREFIX}/billing`,
  description: '账单页：只读的档位、渠道配额与生成用量（自建部署按 P4 呈现最高档）',
  writes: false,
  instructions: '这是只读账单页：档位、渠道配额、生成用量。不要在这里改账；'
    + '配额不足时说明需要升级档位或等下个周期，已排期内容不受影响。'
    + '自建部署（无支付方密钥）按 P4 呈现最高档并放行配额。',
}
