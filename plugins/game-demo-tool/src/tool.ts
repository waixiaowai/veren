/**
 * The `demo_assemble` tool body and its real registration on the host tool registry.
 * The body is a pure function of its arguments and the behavior version baked into
 * the running build, so the same installed package answers `v1:<topic>` when built
 * from 0.1.0 and `v2:<topic>` when built from 0.2.0 — the observable difference the
 * author-economy upgrade acceptance relies on.
 *
 * `demo_assemble` 工具体及其在宿主工具注册表上的真实注册。工具体是"参数 + 当前构建行为版本"的纯函数，
 * 因此同一份安装包在 0.1.0 构建下答 `v1:<topic>`，在 0.2.0 构建下答 `v2:<topic>`——这正是作者经济升级
 * 验收依赖的可观察差异。
 *
 * @module @veren/game-demo-tool/tool
 */

import { defineTool } from '@deepseek-ai/dsh-tools'
import type { Context } from '@deepseek-ai/cordis'
import { behaviorPrefixOf, DEMO_TOOL_NAME, type AssembleResult } from './contract.js'

/** The model-facing description: what it does, its one required argument and its versioned answer. 面向模型的描述：做什么、唯一必填参数、带版本的答案。 */
const TOOL_DESCRIPTION =
  'Assemble one demonstration output for a topic. This tool proves a licensed author plugin '
  + 'is really installed and assembled: the answer starts with the plugin behavior version '
  + '(`v1:` for 0.1.0, `v2:` for 0.2.0) followed by the topic. Pass a short non-empty topic.'

/** The tool parameter schema: one required topic string. 工具参数 schema：一个必填的主题字符串。 */
const TOOL_PARAMETERS = {
  topic: {
    type: 'string' as const,
    required: true as const,
    description: 'Short non-empty topic to assemble, such as "market" or "workshop".',
  },
}

/**
 * Run the demo assembly for one behavior version. This is the exact body the
 * registered tool executes, exported so tests can call the same code without
 * reconstructing an execution context.
 * 执行某个行为版本的示范装配。这就是已注册工具执行的同一段代码，导出以便测试直接调用，无需重建执行上下文。
 * @param args - the model arguments, validated here.
 * @param version - the behavior version baked into this build.
 * @returns the canonical answer, `assembled` being `<vN>:<topic>`.
 * @throws GAME_DEMO_INPUT_REQUIRED style error when the topic is missing or empty.
 */
export function assembleDemo(args: unknown, version: string): AssembleResult {
  const topic = topicOf(args)
  return { topic, assembled: `${behaviorPrefixOf(version)}:${topic}`, version }
}

/** Read the required topic string, refusing anything else with a model-readable message. 读取必填主题字符串；其他形状以模型可读消息拒绝。 */
function topicOf(args: unknown): string {
  if (typeof args !== 'object' || args === null) {
    throw new Error('demo_assemble requires an object argument with a non-empty "topic" string')
  }
  const topic = (args as Readonly<Record<string, unknown>>)['topic']
  if (typeof topic !== 'string' || topic.trim() === '') {
    throw new Error('demo_assemble requires a non-empty "topic" string')
  }
  return topic.trim()
}

/**
 * Assemble the tool definition for one behavior version. 为一个行为版本组装工具定义。
 * @param version - the behavior version this build carries.
 * @returns the definition the host registry accepts.
 */
export function demoAssembleTool(version: string) {
  return defineTool({
    name: DEMO_TOOL_NAME,
    description: TOOL_DESCRIPTION,
    parameters: TOOL_PARAMETERS,
    output: {
      schema: { type: 'json' } as const,
      render: (_args, value) => [{ type: 'text' as const, text: JSON.stringify(value) }],
    },
    execute: async (args: unknown) => assembleDemo(args, version),
    presentCall: args => ({ card: 'generic', title: 'Assemble demo product', kind: 'other', rawInput: args }),
  })
}

/**
 * Register `demo_assemble` on the host registry. 在宿主注册表上注册 `demo_assemble`。
 * @param ctx - the host context carrying `tools`.
 * @param version - the behavior version this build carries.
 * @returns the exact disposer `tools.register` handed out, so unmount removes the row.
 */
export function registerDemoTool(ctx: Context, version: string): () => void {
  return ctx.tools.register(demoAssembleTool(version))
}
