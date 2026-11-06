/** @jsxRuntime automatic @jsxImportSource @veren/prompt-core */
/**
 * 生产与权利面的两页：生产（P-CRAFT，草稿→付审核费→测试→审核）与库存
 * （P-INVENTORY，授权/剩余次数/作品/装配结果）。
 * The production and rights face's two pages: production (P-CRAFT) and the
 * inventory (P-INVENTORY: licenses, remaining uses, produced assets and mounts).
 * @module @veren/economy-app/pages-work
 */
import type { ComponentPageMeta, PageFC } from '@veren/prompt-page'
import { CRAFT_URL, INVENTORY_URL } from './definition.ts'
import { PageFrame } from './page-frame.tsx'
import { requireRuntime, scheduleFirstScreen, scopeOf } from './runtime.ts'
import { CRAFT_TOOLS, INVENTORY_TOOLS, toolOf } from './tools.ts'
import type { ToolPorts } from './types.ts'
import { craftText, inventoryText } from './views-work.ts'

/** 生产页组件体（一次性渲染）/ the production body */
export const CraftPage: PageFC = (props, agent) => {
  const runtime = requireRuntime()
  const scope = scopeOf(props)
  const ports: ToolPorts = { runtime, scope }
  for (const local of CRAFT_TOOLS) agent.ctx.tools.register(toolOf(local, ports))
  scheduleFirstScreen(agent, 'economy:craft:first-screen', scope, async () => await craftText(runtime, scope.actor))
  return (
    <PageFrame
      title="道具与技能生产 / Production"
      summary="选择道具开发或技能开发：建草稿 → 支付不可退的审核费 → 自测 → 送审；通过后写入不可变版本并上架。"
      tools={CRAFT_TOOLS}
      notes={[
        'create_craft 建草稿不收费；fund_craft 支付当前审核费（被拒也不退）',
        'advance_craft 由作者推进：funded→testing→review；review_craft 只能由独立审核者执行',
        '被拒保留草稿与证据可修复；发布版本不可变，修订是新版本',
      ]}
      actor={scope.actor}
      requiresActor
    />
  )
}

/** 生产页契约面 / the production page's contract face */
export const CraftMeta: ComponentPageMeta = {
  name: 'craft',
  url: CRAFT_URL,
  description: '道具与技能生产：草稿到发布的状态面、审核费与失败后果',
  writes: true,
  instructions: '这是生产页。首屏以一条消息送达：本页主体自己的生产单（草稿/已资助/测试中/审核中/已发布/已拒）与当前审核费、'
    + '每条生产单的下一步；更具体的成本与失败后果在正文。'
    + '建草稿用 economy__create_craft（kind/title/artifact_ref/price/idempotency_key 必填，技能要声明依赖的道具版本）；'
    + '支付不可退审核费用 economy__fund_craft；推进用 economy__advance_craft（to=testing|review）；'
    + '审核用 economy__review_craft（独立审核者，approve 写入不可变版本，reject 保留草稿并记录原因）；'
    + '列出自己的生产单用 economy__list_crafts。'
    + '成本与失败后果必须对用户讲清：审核费不可退、被拒保留草稿、发布版本不可变。'
    + '主体来自 URL 查询串 personId/controllerId；本页缺主体即整页 unavailable。'
    + '四态：ready 数据行；no data 尚无生产单（给建草稿入口）；unavailable 主体缺失；failed 给原因。',
  instanceTitle: () => '生产',
}

/** 库存页组件体（一次性渲染）/ the inventory body */
export const InventoryPage: PageFC = (props, agent) => {
  const runtime = requireRuntime()
  const scope = scopeOf(props)
  const ports: ToolPorts = { runtime, scope }
  for (const local of INVENTORY_TOOLS) agent.ctx.tools.register(toolOf(local, ports))
  scheduleFirstScreen(agent, 'economy:inventory:first-screen', scope, async () => await inventoryText(runtime, scope.actor))
  return (
    <PageFrame
      title="库存 / Inventory"
      summary="查看授权、剩余次数与作品；购买的是固定版本授权，装配与授权是两件事。"
      tools={INVENTORY_TOOLS}
      notes={[
        'list_licenses 列出授权：永久/次数/期限、剩余次数与状态；consume_license 按 execution_id 幂等消耗一次',
        'list_crafts 查看自己的作品与已发布版本',
        '装配结果服务不提供列表：只回答单次装配请求，页面如实写"此区暂不可用"',
      ]}
      actor={scope.actor}
      requiresActor
    />
  )
}

/** 库存页契约面 / the inventory page's contract face */
export const InventoryMeta: ComponentPageMeta = {
  name: 'inventory',
  url: INVENTORY_URL,
  description: '库存：授权与剩余次数、作品与装配结果',
  writes: true,
  instructions: '这是库存页。首屏以一条消息送达：本页主体的授权（方式、剩余次数、固定版本、状态、到期）、作品（含已发布版本）'
    + '与装配结果说明。'
    + '列出授权用 economy__list_licenses；消耗次数型授权用 economy__consume_license（license_id + execution_id，'
    + '同一执行只扣一次；用完返回 ECON_USES_EXHAUSTED，失效返回 ECON_LICENSE_INACTIVE）；列出作品用 economy__list_crafts；'
    + '查看预算用 economy__get_budget。'
    + '次数只扣一次是服务保证；不要用换 execution_id 的方式重试扣减。'
    + '主体来自 URL 查询串 personId/controllerId；缺主体即整页 unavailable。'
    + '四态：ready 数据行；no data 尚无授权/作品；unavailable 主体缺失或装配结果不可列；failed 给原因。',
  instanceTitle: () => '库存',
}
