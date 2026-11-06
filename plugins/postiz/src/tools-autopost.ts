/**
 * 自动发布规则的工具面（模型可调）：建/列/跑/删。规则本身不绕过内容复核——
 * 运行时走的是与手动提交完全相同的提交链。
 * The auto-publish rule tool face (model-callable): create, list, run and delete.
 * A rule never bypasses the review — a run goes through exactly the same
 * submission chain a manual submit does.
 * @module @veren/postiz/tools-autopost
 */
import { defineTool } from '@deepseek-ai/dsh-tools'
import type { AutopostRuleRow } from './store/rows.ts'
import { publicRuleOf } from './automation/rule.ts'
import { OUTPUT_SCHEMA, canonicalRecord, dataValue, renderValue, toErrorValue } from './tools-shared.ts'

/** 自动发布工具绑定 / the auto-publish tool bindings */
export interface AutopostToolBindings {
  readonly organizationId: string
  readonly rules: () => AutopostRuleRow[]
  readonly upsert: (input: RuleInput) => Promise<AutopostRuleRow>
  readonly remove: (ruleId: string) => Promise<boolean>
  readonly run: (ruleId: string) => Promise<{ created: string[], skipped: string[] }>
}

/** 规则入参 / the rule input */
export interface RuleInput {
  readonly feedUrl: string
  readonly title: string
  readonly channelIds: readonly string[]
  readonly useNextSlot: boolean
  readonly onlyNew: boolean
  readonly addPicture: boolean
  readonly rewriteWithModel: boolean
  readonly active: boolean
  readonly ruleId?: string
}

/** 装配自动发布工具 / assembles the auto-publish tools */
export function createPostizAutopostTools(bindings: AutopostToolBindings): Array<ReturnType<typeof defineTool>> {
  return [setRuleTool(bindings), listRulesTool(bindings), runRuleTool(bindings), deleteRuleTool(bindings)]
}

/** set_autopost_rule：新建或更新一条规则 / set_autopost_rule: creates or updates one rule */
function setRuleTool(bindings: AutopostToolBindings) {
  return defineTool({
    name: 'set_autopost_rule',
    description: 'Create or update an auto-publish rule: a feed url, the target channels and the options (next suggested slot, only new entries, add picture, rewrite with the model). 运行时按条目标识去重、提交成功才记已发布；自动发布的内容 creationMethod=AUTOPOST，便于审计。',
    parameters: {
      feedUrl: { type: 'string', required: true, description: '订阅源地址（RSS/Atom/JSON 都可，内网地址会被拒）' },
      title: { type: 'string', required: true, description: '规则名（便于人辨认）' },
      channelIds: { type: 'string', required: true, description: '目标渠道 id，逗号分隔' },
      useNextSlot: { type: 'boolean', description: '是否占用推荐时隙（缺省 true）' },
      onlyNew: { type: 'boolean', description: '是否只在新增条目时发布（缺省 true）' },
      addPicture: { type: 'boolean', description: '是否自动配图（缺省 false）' },
      rewriteWithModel: { type: 'boolean', description: '是否用模型改写摘要（缺省 false）' },
      active: { type: 'boolean', description: '是否启用（缺省 true）' },
      ruleId: { type: 'string', description: '已存在的规则 id（缺省=新建）' },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async (args: unknown) => {
      try {
        const row = await bindings.upsert(ruleInputOf(args))
        return dataValue(canonicalRecord(publicRuleOf(row)))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/** 工具入参 → 规则入参（缺省按"启用、占推荐时隙、只看新增"）/ the tool args → the rule input (defaults: active, next slot, only new) */
function ruleInputOf(args: unknown): RuleInput {
  const input = args as Record<string, unknown>
  const channelIds = String(input['channelIds'] ?? '').split(',').map((entry) => entry.trim()).filter((entry) => entry.length > 0)
  return {
    feedUrl: String(input['feedUrl'] ?? ''),
    title: String(input['title'] ?? ''),
    channelIds,
    useNextSlot: input['useNextSlot'] !== false,
    onlyNew: input['onlyNew'] !== false,
    addPicture: input['addPicture'] === true,
    rewriteWithModel: input['rewriteWithModel'] === true,
    active: input['active'] !== false,
    ...(typeof input['ruleId'] === 'string' ? { ruleId: input['ruleId'] } : {}),
  }
}

/** list_autopost_rules：列本组织规则 / list_autopost_rules: lists the org's rules */
function listRulesTool(bindings: AutopostToolBindings) {
  return defineTool({
    name: 'list_autopost_rules',
    description: 'List this organization\'s auto-publish rules with their options, last run and last error. 规则失败只记录并等下一轮，不影响已排期内容。',
    parameters: {},
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async () => {
      try {
        const rows = bindings.rules().filter((row) => row.organizationId === bindings.organizationId).map((row) => canonicalRecord(publicRuleOf(row)))
        return dataValue(canonicalRecord({ rules: rows }))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/** run_autopost_rule：立刻跑一条规则 / run_autopost_rule: runs one rule now */
function runRuleTool(bindings: AutopostToolBindings) {
  return defineTool({
    name: 'run_autopost_rule',
    description: 'Run one auto-publish rule immediately and answer the created groups and the skipped entry ids. 同一订阅源条目只发布一次（条目标识是幂等键）；订阅源取不到时返回空并记录原因。',
    parameters: {
      ruleId: { type: 'string', required: true, description: '规则 id' },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 60_000,
    execute: async (args: unknown) => {
      try {
        const input = args as { readonly ruleId: string }
        const result = await bindings.run(input.ruleId)
        return dataValue(canonicalRecord({ created: result.created, skipped: result.skipped }))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}

/** delete_autopost_rule：删规则（已发布条目留痕）/ delete_autopost_rule: deletes one rule (published entries stay on record) */
function deleteRuleTool(bindings: AutopostToolBindings) {
  return defineTool({
    name: 'delete_autopost_rule',
    description: 'Delete one auto-publish rule. 已生成的内容与"已发布条目"记录都保留（删规则不会撤销历史发布）。',
    parameters: {
      ruleId: { type: 'string', required: true, description: '规则 id' },
    },
    output: { schema: OUTPUT_SCHEMA, render: renderValue },
    timeoutMs: 20_000,
    execute: async (args: unknown) => {
      try {
        const input = args as { readonly ruleId: string }
        return dataValue(canonicalRecord({ deleted: await bindings.remove(input.ruleId) }))
      } catch (error: unknown) {
        return toErrorValue(error)
      }
    },
  })
}
