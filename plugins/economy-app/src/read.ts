/**
 * 读取规整：把一次服务读折叠成"值或失败"，让每个视图分区自己决定怎么如实说明
 * （局部失败不阻塞其它分区——钱包事实不因论坛失败而消失）。
 *
 * Read normalization: fold one service read into "value or failure" so every
 * view section decides how to state it honestly (a local failure never blocks
 * the other sections — the wallet's facts survive a forum failure).
 * @module @veren/economy-app/read
 */
/** 一次读取的结果 / one read's result */
export type ReadResult<T> = { readonly value: T } | { readonly error: unknown }

/** 执行一次读取并折叠结果 / run one read and fold the result */
export async function readOr<T>(read: () => Promise<T>): Promise<ReadResult<T>> {
  try {
    return { value: await read() }
  } catch (error: unknown) {
    return { error }
  }
}

/** 结果是否为失败（类型守卫）/ whether the result is a failure (type guard) */
export function failed<T>(result: ReadResult<T>): result is { readonly error: unknown } {
  return 'error' in result
}
