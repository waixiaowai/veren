/**
 * 内存产物源：让全部 spec 不触磁盘、并发安全。
 * In-memory artifact source: keeps every spec off the disk and concurrency-safe.
 *
 * @module @veren/harness2/tests/helpers/memory-source
 */
import type { ArtifactFile, ArtifactSource } from '../../src/artifact-source.ts'

/** 一个内存产物源 / one in-memory artifact source. */
export class MemoryArtifactSource implements ArtifactSource {
  readonly root = '/virtual-runs'
  private readonly files = new Map<string, string>()

  /** 写入一个文本产物（路径用 `/`）/ put a text artifact (paths use `/`). */
  put(path: string, text: string): this {
    this.files.set(path, text)
    return this
  }

  /** 写入一个 JSON 产物 / put a JSON artifact. */
  putJson(path: string, value: unknown): this {
    return this.put(path, JSON.stringify(value))
  }

  async listFiles(): Promise<readonly ArtifactFile[]> {
    return [...this.files.entries()]
      .map(([path, text]) => ({ path, mtimeMs: 1, size: text.length }))
      .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  }

  async readText(path: string): Promise<string> {
    const value = this.files.get(path)
    if (value === undefined) throw new Error(`artifact not found / 产物不存在: ${path}`)
    return value
  }

  async exists(path: string): Promise<boolean> {
    if (this.files.has(path)) return true
    const prefix = `${path}/`
    return [...this.files.keys()].some(key => key.startsWith(prefix))
  }

  async listDir(path: string): Promise<readonly string[]> {
    const prefix = path === '' ? '' : `${path}/`
    const names = new Set<string>()
    for (const key of this.files.keys()) {
      if (!key.startsWith(prefix)) continue
      const rest = key.slice(prefix.length)
      const head = rest.split('/')[0]
      if (head !== undefined && head !== '') names.add(head)
    }
    return [...names].sort()
  }
}

/** 构造空内存产物源 / construct an empty in-memory source. */
export function memorySource(): MemoryArtifactSource {
  return new MemoryArtifactSource()
}
