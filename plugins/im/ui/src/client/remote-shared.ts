/**
 * The building blocks every hand-built Remote definition in this package
 * shares: one strict single-value codec, one required JSON parameter, and the
 * result envelope the Host returns.
 *
 * They live in their own module because both namespace definitions — `im` and
 * `imConv` — need them, and neither owns the other.
 *
 * 本包每个手工构造的 Remote 定义共用的积木：单个值的严格编解码器、一个必需的 JSON 参数，以及
 * 宿主统一返回的结果信封。
 *
 * 它们单独成模块，因为 `im` 与 `imConv` 两个命名空间定义都需要它们，而谁都不该拥有谁。
 *
 * @module @veren/im-ui/client/remote-shared
 */

import type { TypertRemoteCodecSpec, TypertRemoteParameterSpec } from '@deepseek-ai/dsh-typert-protocol'
import type { z } from 'zod'

/** A Remote call result: the committed value, or the Host's structured refusal. */
/** 一次 Remote 调用的结果：已提交的值，或宿主的结构化拒绝。 */
export type ImRemoteResult<Value> =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly error: { readonly code: string; readonly message: string } }

/** One strict codec over a Zod factory. Shared with the `imTurn` definition. */
/** 基于 Zod 工厂的一个严格编解码器。与 `imTurn` 定义共用。 */
export function codec(typeSymbol: string, create: () => z.ZodType): TypertRemoteCodecSpec {
  return { mode: 'strict', typeSymbol, create }
}

/** One required parameter, keyed by its Host parameter name. */
/** 一个必需参数，键为宿主侧的参数名。 */
export function parameter(name: string, typeSymbol: string, create: () => z.ZodType): TypertRemoteParameterSpec {
  const spec = codec(typeSymbol, create)
  return { name, wire: name, source: 'json', codec: spec, strictCodec: spec }
}
