/** @jsxRuntime automatic @jsxImportSource @veren/prompt-core */
/**
 * 经济首页（P-HOME）：待办任务、待恢复订单与预算告警的入口；只读仪表盘。
 * The economy home (P-HOME): entrances from todo quests, parked orders and budget
 * alerts; a read-only dashboard.
 * @module @veren/economy-app/pages-home
 */
import type { ComponentPageMeta, PageFC } from '@veren/prompt-page'
import { HOME_URL } from './definition.ts'
import { PageFrame } from './page-frame.tsx'
import { requireRuntime, scheduleFirstScreen, scopeOf } from './runtime.ts'
import { HOME_TOOLS, toolOf } from './tools.ts'
import type { ToolPorts } from './types.ts'
import { homeText } from './views-quests.ts'

/** 首页组件体（一次性渲染）/ the home body (one-shot render) */
export const HomePage: PageFC = (props, agent) => {
  const runtime = requireRuntime()
  const scope = scopeOf(props)
  const ports: ToolPorts = { runtime, scope }
  for (const local of HOME_TOOLS) agent.ctx.tools.register(toolOf(local, ports))
  // 首屏读取：effect 发起、followup 送达（宿主不经手取数）
  // / the first-screen read: an effect starts it, a followup delivers it
  scheduleFirstScreen(agent, 'economy:home:first-screen', scope, async () => await homeText(runtime, scope.actor))
  return (
    <PageFrame
      title="经济 / Economy"
      summary="从待办任务、待恢复订单与预算告警进入行动：本页给出队列聚合、预算事实与各页面入口。"
      tools={HOME_TOOLS}
      notes={[
        '首页只读：没有发布、购买或改动余额的工具，动作在对应页面完成',
        '预算告警分两类：VC 额度与模型 token 额度，互不折算',
        '打开其它页面时主体随 URL 带过去（personId/controllerId），新会话才有力可动钱',
      ]}
      actor={scope.actor}
      requiresActor={false}
    />
  )
}

/** 首页契约面 / the home page's contract face */
export const HomeMeta: ComponentPageMeta = {
  name: 'home',
  url: HOME_URL,
  description: '经济首页：队列与成交聚合、VC 与 token 预算告警、各页面入口',
  instructions: '这是经济应用的首页（只读仪表盘）。打开后首屏以一条消息送达：队列与成交聚合（任务状态计数、订单、结算奖励、'
    + '争议、模型 token）、本页主体的 VC 余额与两类额度（VC / token 分开），以及各页面入口 URL。'
    + '主体来自 URL 查询串 personId 与 controllerId；缺主体时预算区如实显示 unavailable，不要编造金额。'
    + '读面工具：economy__list_quests（按 status 盘点任务）、economy__get_health（聚合健康）、economy__get_budget（预算与用量）。'
    + '本页没有写工具——发布任务去任务页、购买去市场页、拨款与设限去钱包页；打开入口 URL 时带上主体参数。'
    + '四态如实区分：ready 由数据行表达；no data 写明创建入口；filter matched nothing 与空数据分开；'
    + 'unavailable / failed 给原因并保留重试。',
  instanceTitle: () => '经济首页',
}
