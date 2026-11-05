/**
 * The site configuration service: one cached snapshot, one validated write.
 *
 * Reads go through `snapshot()`; writes go through `save()`, which validates
 * the whole patch before any key is touched and invalidates the cache only
 * after the commit. That ordering is what config.md asks for, and keeping it in
 * one class means no module can accidentally write around it.
 *
 * 站点配置服务：一份缓存快照，一次受控写入。
 *
 * 读取走 `snapshot()`；写入走 `save()`——它在碰任何键之前校验整份补丁，只在提交之后失效缓存。
 * 这个顺序正是 config.md 要求的，而把它收在一个类里，意味着没有模块能绕过去直接写。
 *
 * @module @veren/forum-config/store
 */

import { domainError, type MemberId } from '@veren/forum-domain'
import { publicConfigOf, type PublicConfig } from './public-face.ts'
import {
  DEFAULT_CONFIG, mergeConfig,
  type ConfigPatch, type ConfigSnapshot,
} from './snapshot.ts'
import { validateConfigPatch, type FieldIssue } from './validate.ts'

/**
 * The durable side of configuration: where patches are read and written.
 *
 * Implementations are storage adapters; the store below never reaches past this
 * interface, so swapping the backend cannot change a validation rule.
 * 配置的持久化面：补丁读写发生的地方。实现是存储适配器；下面的 store 永不越过这个接口，
 * 因此换后端不可能改变校验规则。
 */
export interface ConfigPersistence {
  /**
   * Read the stored patch, or `undefined` when nothing was ever saved.
   * @returns the stored patch.
   */
  load(): Promise<ConfigPatch | undefined>
  /**
   * Persist one already-validated patch in a single transaction.
   * @param patch - the validated patch.
   * @param operatorId - who saved it, for the audit entry.
   */
  store(patch: ConfigPatch, operatorId: MemberId): Promise<void>
}

/**
 * The configuration service every module injects.
 *
 * `snapshot()` is cheap after the first call: the value is cached until a write
 * invalidates it. A failed invalidation is tolerated — the design prefers
 * serving a stale value for one window over refusing writes (architecture.md
 * §3.3).
 * 每个模块注入的配置服务。首次调用之后 `snapshot()` 很便宜：值会缓存，直到写入把它失效。
 * 失效失败可以容忍——设计宁可在一个窗口内读旧值，也不拒绝写入（architecture.md §3.3）。
 */
export class ConfigService {
  private cache: ConfigSnapshot | undefined
  private loading: Promise<ConfigSnapshot> | undefined

  /**
   * @param persistence - where patches live.
   * @param defaults - the site defaults, normally `DEFAULT_CONFIG`.
   */
  constructor(
    private readonly persistence: ConfigPersistence,
    private readonly defaults: ConfigSnapshot = DEFAULT_CONFIG,
  ) {}

  /**
   * Read the effective snapshot, loading it once and caching it.
   * @returns the snapshot every module reads.
   */
  async snapshot(): Promise<ConfigSnapshot> {
    this.cache ??= await this.loadOnce()
    return this.cache
  }

  /**
   * Load the stored patch and merge it over the defaults.
   * @returns the merged snapshot.
   */
  private async loadOnce(): Promise<ConfigSnapshot> {
    this.loading ??= this.persistence.load().then(
      patch => (patch === undefined ? this.defaults : mergeConfig(this.defaults, patch)),
      () => this.defaults,
    )
    return this.loading
  }

  /**
   * Read the anonymous projection of the snapshot (CF-5).
   * @returns the guest-visible subset.
   */
  async publicConfig(): Promise<PublicConfig> {
    return publicConfigOf(await this.snapshot())
  }

  /**
   * Validate and save one patch.
   *
   * An invalid patch writes nothing: the returned issues are the operator's
   * field-level errors, and the old configuration keeps serving (CF-2).
   * 校验并保存一份补丁。非法补丁一个键都不写：返回的问题是运营者的字段级错误，旧配置继续服务（CF-2）。
   * @param patch - the proposed change.
   * @param operatorId - who is saving it.
   * @returns the issues found; empty means the patch was saved.
   */
  async save(patch: ConfigPatch, operatorId: MemberId): Promise<readonly FieldIssue[]> {
    const issues = validateConfigPatch(patch)
    if (issues.length > 0) return issues
    await this.persistence.store(patch, operatorId)
    await this.invalidate()
    return []
  }

  /**
   * Drop the cache so the next read reloads from storage.
   *
   * Invalidation happens after commit, never before: a commit that fails must
   * not leave readers reloading a value the database never accepted.
   * 丢弃缓存，让下一次读取重新加载。失效发生在提交之后而绝非之前：失败的提交不该让读者去重载
   * 数据库从未接受的值。
   */
  async invalidate(): Promise<void> {
    this.cache = undefined
    this.loading = undefined
  }

  /**
   * Require that a content module is open before publishing into it.
   * @param kind - the content kind whose module must be open.
   * @throws ForumError - when the operator closed that module.
   */
  async assertModuleOpen(kind: 'topic' | 'tweet' | 'qa' | 'article'): Promise<void> {
    const snapshot = await this.snapshot()
    if (!snapshot.modules[kind]) throw domainError('该内容模块已关闭')
  }
}
