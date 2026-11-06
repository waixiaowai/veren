/**
 * 工具共享的小件：输出契约（规范值 = 任意 JSON）、列表参数解析与页作用域拒绝。
 *
 * 输出统一为 `{ ok, text }` / `{ ok, code, message, retryable }`，渲染即 JSON 文本，
 * 模型与 UI 读同一份规范值。
 *
 * Small shared tool pieces: the output contract (the canonical value is any
 * JSON), list-argument parsing and the page-scope refusal.
 *
 * The outcome is uniformly `{ ok, text }` or `{ ok, code, message, retryable }`;
 * rendering is JSON text, so the model and the UI read the same canonical value.
 * @module @veren/economy-app/tool-kit
 */
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import { renderOutcome, refusal } from './tool-result.ts'
import type { ToolPorts, ToolRefusal } from './types.ts'

/** 工具定义构建器（端口 → 定义）/ a tool-definition builder (ports → definition) */
export type ToolBuilder = (ports: ToolPorts) => ToolDefinition

/** 输出契约：任意无损 JSON + JSON 文本渲染 / the output contract: any lossless JSON, rendered as JSON text */
export const TOOL_OUTPUT = { schema: { type: 'json' } as const, render: renderOutcome } as const

/** 页作用域缺失的稳定码 / the stable code for a missing page scope */
export const PAGE_SCOPE_CODE = 'economy/page-scope'

/** 页作用域缺参数（详情工具只处理本页那一条）/ a missing page param (detail tools handle this page's one record) */
export function pageScopeRefusal(what: string): ToolRefusal {
  return refusal(PAGE_SCOPE_CODE, `本页没有可用的 ${what} 参数；请从对应详情页打开后再调用。/ no ${what} param on this page.`)
}

/** 列表参数：换行、逗号或分号分隔，去空 / list argument: newline/comma/semicolon separated, empties dropped */
export function splitList(value: string | undefined): string[] {
  if (value === undefined) return []
  return value.split(/[\n,;，；]+/).map(item => item.trim()).filter(item => item.length > 0)
}

/** 可选属性展开（exactOptionalPropertyTypes 下的显式写法）/ spread an optional property explicitly under exactOptionalPropertyTypes */
export function optional<K extends string, V>(key: K, value: V | undefined): { [P in K]?: V } {
  return (value === undefined ? {} : { [key]: value }) as { [P in K]?: V }
}
