/**
 * The small structural subset of the Host Cordis context this plugin uses.
 * The bundle imports no Harness package: it must load from a profile whose
 * resolver knows only the profile scope, so the contract it relies on is
 * declared here instead of imported.
 */

/** One model-facing content block. */
export interface ContentBlock {
  readonly type: 'text'
  readonly text: string
}

/**
 * Raw JSON Schema node in the subset the tool registry enforces: one type,
 * object properties/required/additionalProperties, array items, scalar enum or
 * const, and exact-one `oneOf`.
 */
export interface JsonSchemaNode {
  readonly type?: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean' | 'null'
  readonly properties?: Readonly<Record<string, JsonSchemaNode>>
  readonly required?: readonly string[]
  readonly additionalProperties?: boolean
  readonly items?: JsonSchemaNode
  readonly oneOf?: readonly JsonSchemaNode[]
  readonly description?: string
}

/** Invocation context handed to a tool body. */
export interface ToolExecution {
  readonly signal: AbortSignal
}

/** Typed authoring form of one tool. */
export interface ToolDefinition<Args, Value> {
  readonly name: string
  readonly description: string
  readonly parameters: JsonSchemaNode
  readonly output: {
    readonly schema: JsonSchemaNode
    render(args: Args, value: Value): ContentBlock[]
  }
  execute(args: Args, exec: ToolExecution): Promise<Value>
}

/**
 * Registry-facing form of one tool. Arguments and value stay `unknown` because
 * the Host registry validates neither for a directly registered definition;
 * the tool body parses its arguments and declares its value schema.
 */
export interface RegisteredTool {
  readonly name: string
  readonly description: string
  readonly parameters: JsonSchemaNode
  readonly output: {
    readonly schema: JsonSchemaNode
    render(args: unknown, value: unknown): ContentBlock[]
  }
  execute(args: unknown, exec: ToolExecution): Promise<unknown>
}

/**
 * Erase the authoring generics at the registry boundary.
 * @param definition - one typed tool.
 * @returns the same tool with untyped invocation entry points.
 */
export function defineTool<Args, Value>(definition: ToolDefinition<Args, Value>): RegisteredTool {
  return {
    name: definition.name,
    description: definition.description,
    parameters: definition.parameters,
    output: {
      schema: definition.output.schema,
      render: (args, value) => definition.output.render(args as Args, value as Value),
    },
    execute: (args, exec) => definition.execute(args as Args, exec),
  }
}

/** Registry of the tools this plugin contributes. */
export interface ToolsService {
  register(definition: RegisteredTool): () => void
}

/** Host context bindings used by the plugin entry. */
export interface Context {
  effect(callback: () => (() => void) | void): () => void
  readonly tools: ToolsService
}

/** Standard Schema contract Cordis uses to validate a plugin's Config. */
export interface StandardSchema<Value> {
  readonly '~standard': {
    readonly version: 1
    readonly vendor: string
    validate(value: unknown): { readonly value: Value } | { readonly issues: readonly { readonly message: string }[] }
  }
}
