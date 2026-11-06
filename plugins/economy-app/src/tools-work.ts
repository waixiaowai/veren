/**
 * 生产与权利面工具（生产页、库存页共七件）：建草稿、付审核费、推进、审核、
 * 列出自己的生产单、列授权、消耗一次授权。
 *
 * 失败后果原样可见：审核费不可退、被拒保留草稿；次数型授权按 execution_id 幂等消耗。
 * The production and rights tools (seven, across the production and inventory
 * pages): create a draft, pay the review fee, advance, review, list one's own
 * production orders, list licenses and consume one use.
 *
 * Failure consequences stay visible: the review fee is non-refundable and a
 * rejection keeps the draft; a counted license is consumed idempotently by
 * execution id.
 * @module @veren/economy-app/tools-work
 */
import { defineTool } from '@deepseek-ai/dsh-tools'
import { withActor } from './tool-result.ts'
import { TOOL_OUTPUT, splitList } from './tool-kit.ts'
import { bullets, heading, kv, paragraphs, quote } from './text.ts'
import type { CraftRow, LicenseRow, ToolPorts, ToolOutcome } from './types.ts'
import { craftSection, licenseSection } from './views-work.ts'

/** 一张生产单的结果文本 / one production order's result text */
function craftResult(title: string, craft: CraftRow, note: string): string {
  return paragraphs([heading(title), bullets([
    kv('生产单 / craft', `${craft.id} ${craft.title}`),
    kv('状态 / status', craft.status),
    kv('售价 / price', `${String(craft.price)} VC`),
    kv('审核费 / review fee', `${String(craft.review_fee)} VC`),
    kv('版本 / version', craft.version_id ?? '—'),
    kv('拒审原因 / reject reason', craft.reject_reason ?? '—'),
  ]), quote(note)])
}

/** create_craft 的参数 / create_craft's arguments */
interface CraftArgs {
  readonly kind: 'tool' | 'skill'
  readonly title: string
  readonly artifact_ref: string
  readonly price: number
  readonly idempotency_key: string
  readonly dependencies?: string
  readonly test_evidence?: string
  readonly license_mode?: 'permanent' | 'uses'
  readonly license_uses?: number
}

/** 建草稿的动作体：草稿阶段不花钱 / the draft action: creating a draft costs nothing */
async function createCraft(ports: ToolPorts, args: CraftArgs): Promise<ToolOutcome> {
  return await withActor(ports.scope, async actor => {
    const craft = await ports.runtime.economy.crafts.create({
      author: actor,
      kind: args.kind,
      title: args.title,
      artifactRef: args.artifact_ref,
      dependencies: splitList(args.dependencies),
      testEvidence: splitList(args.test_evidence),
      price: args.price,
      ...(args.license_mode === undefined ? {} : { licenseMode: args.license_mode }),
      ...(args.license_uses === undefined ? {} : { licenseUses: args.license_uses }),
      idempotencyKey: args.idempotency_key,
    })
    return craftResult('已建草稿 / Draft created', craft, '草稿阶段不花钱；fund_craft 会支付不可退的审核费。')
  })
}

/** fund_craft 的动作体：支付不可退审核费 / the fund action: pay the non-refundable review fee */
async function fundCraft(ports: ToolPorts, craftId: string): Promise<ToolOutcome> {
  return await withActor(ports.scope, async actor => craftResult(
    '已资助 / Funded',
    await ports.runtime.economy.crafts.fund({ craftId, actor }),
    '审核费已消耗且被拒不退；接下来自测并用 advance_craft 推进到 testing。',
  ))
}

/** advance_craft 的动作体：作者推进自己的生产单 / the advance action: the author moves its own order */
async function advanceCraft(ports: ToolPorts, craftId: string, to: 'testing' | 'review'): Promise<ToolOutcome> {
  return await withActor(ports.scope, async actor => craftResult(
    '已推进 / Advanced',
    await ports.runtime.economy.crafts.advance({ craftId, actor, to }),
    to === 'review' ? '已进入审核；作者不能审自己的作品，等待独立审核者。' : '已进入测试；测试通过后推进到 review。',
  ))
}

/** review_craft 的参数 / review_craft's arguments */
interface ReviewArgs {
  readonly craft_id: string
  readonly verdict: 'approve' | 'reject'
  readonly reason?: string
}

/** review_craft 的动作体：独立审核 / the review action: an independent reviewer decides */
async function reviewCraft(ports: ToolPorts, args: ReviewArgs): Promise<ToolOutcome> {
  return await withActor(ports.scope, async actor => craftResult(
    '已审核 / Reviewed',
    await ports.runtime.economy.crafts.review({
      craftId: args.craft_id,
      reviewer: actor,
      verdict: args.verdict,
      ...(args.reason === undefined ? {} : { reason: args.reason }),
    }),
    args.verdict === 'approve' ? '通过后写入不可变版本并上架。' : '被拒保留草稿与证据，审核费不退。',
  ))
}

/** 授权行的结果文本 / one license's result text */
function licenseResult(title: string, license: LicenseRow): string {
  return paragraphs([heading(title), bullets([
    kv('授权 / license', license.id),
    kv('状态 / status', license.status),
    kv('方式 / mode', license.mode),
    kv('剩余次数 / remaining uses', license.remaining_uses === null ? '不限 / unlimited' : String(license.remaining_uses)),
    kv('版本 / version', license.version_id),
  ])])
}

/** list_crafts 定义：列出自己的生产单 / the list_crafts definition */
export function listCraftsTool(ports: ToolPorts): ReturnType<typeof defineTool> {
  return defineTool({
    name: 'list_crafts',
    description: '只读列出本页主体自己的生产单（草稿→发布的状态、审核费与拒审原因）。'
      + 'Read-only list of the page actor\'s own production orders.',
    parameters: {},
    output: TOOL_OUTPUT,
    execute: async () => await withActor(ports.scope, async actor => await craftSection(ports.runtime, actor)),
  })
}

/** list_licenses 定义：列出自己的授权 / the list_licenses definition */
export function listLicensesTool(ports: ToolPorts): ReturnType<typeof defineTool> {
  return defineTool({
    name: 'list_licenses',
    description: '只读列出本页主体持有的授权：方式、剩余次数、固定版本与状态。'
      + 'Read-only list of the page actor\'s licenses: mode, remaining uses, frozen version and status.',
    parameters: {},
    output: TOOL_OUTPUT,
    execute: async () => await withActor(ports.scope, async actor => await licenseSection(ports.runtime, actor)),
  })
}

/** consume_license 定义：消耗一次次数型授权 / the consume_license definition */
export function consumeLicenseTool(ports: ToolPorts): ReturnType<typeof defineTool> {
  return defineTool({
    name: 'consume_license',
    description: '消耗次数型授权的一次使用：execution_id 幂等（同一执行只扣一次）；已用完返回 ECON_USES_EXHAUSTED，失效返回 ECON_LICENSE_INACTIVE。'
      + 'Consume one use of a counted license, idempotent by execution id.',
    parameters: {
      license_id: { type: 'string', description: '授权 id / license id', required: true },
      execution_id: { type: 'string', description: '本次执行 id（幂等键）/ the execution id (idempotency key)', required: true },
    },
    output: TOOL_OUTPUT,
    execute: async args => await withActor(ports.scope, async () => licenseResult(
      '已消耗一次 / Consumed',
      await ports.runtime.economy.rights.consume({ licenseId: args.license_id, executionId: args.execution_id }),
    )),
  })
}

/** create_craft 定义：建生产单草稿 / the create_craft definition */
export function createCraftTool(ports: ToolPorts): ReturnType<typeof defineTool> {
  return defineTool({
    name: 'create_craft',
    description: '创建一张生产单草稿（道具或技能）：技能必须声明依赖的道具版本；草稿阶段不收费，幂等键去重。'
      + 'Create a production draft (tool or skill); skills must declare tool dependencies; drafting is free.',
    parameters: {
      kind: { type: 'string', enum: ['tool', 'skill'], description: '资产种类 / asset kind', required: true },
      title: { type: 'string', description: '作品标题 / title', required: true },
      artifact_ref: { type: 'string', description: '产物位置 / artifact reference', required: true },
      price: { type: 'integer', description: '发布后的售价（正整数 VC）/ sale price', required: true },
      idempotency_key: { type: 'string', description: '幂等键：一个键一张单 / idempotency key', required: true },
      dependencies: { type: 'string', description: '技能依赖的道具版本 id（换行分隔）/ dependency version ids' },
      test_evidence: { type: 'string', description: '测试与权限证据（换行分隔）/ test and permission evidence' },
      license_mode: { type: 'string', enum: ['permanent', 'uses'], description: '授权方式（缺省 permanent）/ license mode' },
      license_uses: { type: 'integer', description: '次数型授权的次数 / use count for a counted license' },
    },
    output: TOOL_OUTPUT,
    execute: async args => await createCraft(ports, args),
  })
}

/** fund_craft 定义：支付审核费 / the fund_craft definition */
export function fundCraftTool(ports: ToolPorts): ReturnType<typeof defineTool> {
  return defineTool({
    name: 'fund_craft',
    description: '支付不可退的审核费把草稿推进到 funded：仅作者本人；余额不足 ECON_INSUFFICIENT_FUNDS，超额度 ECON_ALLOWANCE_EXCEEDED。'
      + 'Pay the non-refundable review fee as the author; insufficient funds refuse with ECON_INSUFFICIENT_FUNDS.',
    parameters: { craft_id: { type: 'string', description: '生产单 id / craft id', required: true } },
    output: TOOL_OUTPUT,
    execute: async args => await fundCraft(ports, args.craft_id),
  })
}

/** advance_craft 定义：作者推进状态 / the advance_craft definition */
export function advanceCraftTool(ports: ToolPorts): ReturnType<typeof defineTool> {
  return defineTool({
    name: 'advance_craft',
    description: '作者推进自己的生产单：funded→testing（自测）或 testing→review（送审）；非法转移返回 ECON_STATE_CONFLICT。'
      + 'The author advances its own order: funded→testing or testing→review.',
    parameters: {
      craft_id: { type: 'string', description: '生产单 id / craft id', required: true },
      to: { type: 'string', enum: ['testing', 'review'], description: '目标状态 / target state', required: true },
    },
    output: TOOL_OUTPUT,
    execute: async args => await advanceCraft(ports, args.craft_id, args.to),
  })
}

/** review_craft 定义：独立审核 / the review_craft definition */
export function reviewCraftTool(ports: ToolPorts): ReturnType<typeof defineTool> {
  return defineTool({
    name: 'review_craft',
    description: '以独立审核者身份审核一条 review 中的生产单：approve 写入不可变版本并上架，reject 保留草稿并记录原因；自审返回 ECON_CONFLICT_OF_INTEREST。'
      + 'Review one order in review as an independent reviewer; self-review gets ECON_CONFLICT_OF_INTEREST.',
    parameters: {
      craft_id: { type: 'string', description: '生产单 id / craft id', required: true },
      verdict: { type: 'string', enum: ['approve', 'reject'], description: '审核结论 / verdict', required: true },
      reason: { type: 'string', description: '拒审原因（可审计）/ rejection reason (auditable)' },
    },
    output: TOOL_OUTPUT,
    execute: async args => await reviewCraft(ports, args),
  })
}
