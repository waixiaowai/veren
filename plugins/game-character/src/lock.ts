/**
 * One in-process keyed lock: actions sharing a key run one at a time, in the
 * order they arrive.
 *
 * The game services run in a single Host process, so a check-then-pay sequence
 * that reads a row and later writes it would otherwise be interleaved by another
 * request. The lock is the smallest fix that makes those sequences atomic without
 * changing the SQLite schema; it is not a cross-process lock.
 *
 * 一个进程内按键互斥锁：同一 key 的动作按到达顺序串行执行。
 *
 * 游戏服务运行在单个宿主进程里；"先读后付"的序列若不加锁，会被另一个请求穿插。
 * 这是让这些序列原子化的最小修复（不改变 SQLite schema），它不是跨进程锁。
 *
 * @module @veren/game-character/lock
 */

/** Run actions sharing one key sequentially. 同一 key 的动作串行执行。 */
export class KeyedLock {
  private readonly tails = new Map<string, Promise<void>>()

  /**
   * Run one action after every earlier action with the same key.
   * @param key - the resource identity the actions share.
   * @param action - the action to run exclusively for that key.
   * @returns the action's result.
   */
  async run<T>(key: string, action: () => Promise<T>): Promise<T> {
    const previous = this.tails.get(key) ?? Promise.resolve()
    let release = (): void => {}
    const gate = new Promise<void>((resolve) => { release = resolve })
    const tail = previous.then(() => gate)
    this.tails.set(key, tail)
    await previous
    try {
      return await action()
    } finally {
      release()
      if (this.tails.get(key) === tail) this.tails.delete(key)
    }
  }
}
