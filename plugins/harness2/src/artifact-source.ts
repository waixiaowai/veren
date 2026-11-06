/**
 * @veren/harness2 产物源（唯一事实来源的只读接缝）。
 * 三个核心域只经此接口读运行根：磁盘实现用 Node fs 只读扫描；测试可注入内存实现。
 * 控制台绝不写运行根（不变量 5：只读优先）。
 *
 * @veren/harness2 artifact source — the read-only seam to the single source
 * of truth. All three core domains read the runs root only through this
 * interface: the disk implementation scans read-only with Node fs; tests can
 * inject an in-memory implementation. The console never writes the runs root.
 *
 * @module @veren/harness2/artifact-source
 */
import { promises as fs } from 'node:fs'
import { join, relative, sep } from 'node:path'

/** 一个候选产物文件 / one candidate artifact file. */
export interface ArtifactFile {
  /** 相对运行根的路径 / path relative to the runs root. */
  readonly path: string
  /** 文件 mtime（epoch ms）/ file mtime (epoch ms). */
  readonly mtimeMs: number
  /** 文件字节数 / size in bytes. */
  readonly size: number
}

/** 产物源：列出候选文件、读文本、判存在 / the artifact source contract. */
export interface ArtifactSource {
  /** 运行根绝对路径（只读展示，不入 URL）/ absolute runs-root path (display only). */
  readonly root: string
  /** 列出全部候选产物文件 / list every candidate artifact file. */
  listFiles(): Promise<readonly ArtifactFile[]>
  /** 读一个 UTF-8 文本产物；不存在或不可读抛错 / read a text artifact. */
  readText(path: string): Promise<string>
  /** 路径（文件或目录）是否存在 / whether a path exists. */
  exists(path: string): Promise<boolean>
  /** 列出某目录下的直接子项名 / list immediate child names of a directory. */
  listDir(path: string): Promise<readonly string[]>
}

/** 磁盘产物源：把 root 解析成绝对路径，只暴露只读方法 / disk source, read-only. */
export class DiskArtifactSource implements ArtifactSource {
  readonly root: string

  constructor(root: string) {
    this.root = root
  }

  /** 相对路径 → 绝对磁盘路径 / relative path to absolute disk path. */
  private abs(path: string): string {
    return join(this.root, ...path.split('/'))
  }

  async listFiles(): Promise<readonly ArtifactFile[]> {
    const out: ArtifactFile[] = []
    await this.walk(this.root, out)
    return out
  }

  /** 递归收集文件（目录项按名字排序，稳定）/ recursively collect files in stable order. */
  private async walk(dir: string, out: ArtifactFile[]): Promise<void> {
    let entries
    try {
      entries = await fs.readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of [...entries].sort((a, b) => a.name.localeCompare(b.name))) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        await this.walk(full, out)
      } else if (entry.isFile()) {
        await this.stat(full, out)
      }
    }
  }

  /** 收集单文件 stat；失败只跳过该文件 / collect one stat; skip on failure. */
  private async stat(full: string, out: ArtifactFile[]): Promise<void> {
    try {
      const info = await fs.stat(full)
      const path = relative(this.root, full).split(sep).join('/')
      out.push({ path, mtimeMs: info.mtimeMs, size: info.size })
    } catch {
      // 单文件 stat 失败不拖垮整次扫描 / one unreadable file never breaks the scan
    }
  }

  async readText(path: string): Promise<string> {
    return fs.readFile(this.abs(path), 'utf8')
  }

  async exists(path: string): Promise<boolean> {
    try {
      await fs.access(this.abs(path))
      return true
    } catch {
      return false
    }
  }

  async listDir(path: string): Promise<readonly string[]> {
    try {
      const entries = await fs.readdir(this.abs(path), { withFileTypes: true })
      return entries.map(e => e.name).sort()
    } catch {
      return []
    }
  }
}

/** 构造磁盘产物源 / construct a disk artifact source. */
export function createDiskArtifactSource(root: string): ArtifactSource {
  return new DiskArtifactSource(root)
}
