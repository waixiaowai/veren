/**
 * 测试基座：内存版 KvTable 与 storageDomain 外观（不依赖真实 DSH home）。
 * The test base: an in-memory KvTable plus the storageDomain facade (no real
 * DSH home required).
 * @module @veren/postiz/tests/helpers/fake-storage
 */

/** 内存键值表（域表的四原语）/ the in-memory key/value table (the domain table's four primitives) */
class MapTable {
  private readonly map = new Map<string, unknown>()

  get(key: string): unknown {
    return this.map.get(key)
  }

  entries(): Array<[string, unknown]> {
    return [...this.map.entries()]
  }

  async put(key: string, value: unknown): Promise<void> {
    this.map.set(key, value)
  }

  async delete(key: string): Promise<boolean> {
    return this.map.delete(key)
  }
}

/** 已打开域的形状 / the opened domain's shape */
export interface FakeDomain {
  table(name: string): MapTable
  close(): Promise<void>
}

/** 假存储域（按表名懒建内存表）/ the fake storage domain (in-memory tables created lazily by name) */
export function fakeDomainStore(): { open: (domain: unknown) => Promise<FakeDomain> } {
  const tables = new Map<string, MapTable>()
  return {
    open: async (): Promise<FakeDomain> => ({
      table: (name: string): MapTable => {
        const found = tables.get(name)
        if (found !== undefined) return found
        const fresh = new MapTable()
        tables.set(name, fresh)
        return fresh
      },
      close: async () => undefined,
    }),
  }
}
