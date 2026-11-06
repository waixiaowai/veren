/**
 * 渠道适配器注册表：identifier → adapter 的唯一事实源。
 * 通用代码只向它要能力声明与适配器；平台差异全部住在适配器实现里。
 * The channel adapter registry: the single source of identifier → adapter.
 * Generic code asks only here for capabilities and adapters; every platform
 * difference lives inside an adapter implementation.
 * @module @veren/postiz/channel/registry
 */
import type { ChannelAdapter, ChannelCapability, ChannelDescriptor } from '../domain/contract.ts'
import { createMockAdapter } from './mock.ts'
import type { MockOptions } from './mock.ts'
import { createMastodonAdapter } from './mastodon.ts'
import type { MastodonOptions } from './mastodon.ts'

/**
 * 注册表。初始化时把内置适配器（当前：mock）装进来。
 * The registry. At init it loads the built-in adapters (currently: mock).
 */
export class ChannelRegistry {
  private readonly adapters = new Map<string, ChannelAdapter>()

  /** 装配内置适配器；每个 identifier 只能一个（重复=装配缺陷，fail loud）。
   * mock 始终在；真实平台适配器只在部署给了应用凭据时注册（没有凭据=该平台不可用，不伪造）。
   * Loads the built-in adapters; one per identifier (a duplicate is an assembly bug,
   * fail loud). The mock is always present; a real platform adapter registers only
   * when the deployment supplies application credentials (no credentials means the
   * platform is unavailable — never faked). */
  registerBuiltins(options: BuiltInOptions = {}): void {
    this.register(createMockAdapter(options.mock))
    if (options.mastodon !== undefined) this.register(createMastodonAdapter(options.mastodon))
  }

  /** 注册一个适配器 / registers one adapter */
  register(adapter: ChannelAdapter): void {
    const identifier = adapter.descriptor.identifier
    if (this.adapters.has(identifier)) {
      throw new Error(`[postiz] a channel adapter for "${identifier}" is already registered`)
    }
    this.adapters.set(identifier, adapter)
  }

  /** 取能力声明；不存在返回 undefined（调用方转 404 CHANNEL_NOT_FOUND）/
   * looks up a capability; missing → the caller turns it into 404 CHANNEL_NOT_FOUND */
  capabilityOf(identifier: string): ChannelCapability | undefined {
    return this.adapters.get(identifier)?.capability
  }

  /** 取适配器 / looks up an adapter */
  adapterOf(identifier: string): ChannelAdapter | undefined {
    return this.adapters.get(identifier)
  }

  /** 渠道目录（可隐藏项已过滤）/ the channel catalog (hidden entries filtered) */
  catalog(): ChannelDescriptor[] {
    return [...this.adapters.values()]
      .map((adapter) => adapter.descriptor)
      .filter((descriptor) => descriptor.hidden !== true)
  }
}

/** 注册表构建选项 / the registry build options */
export interface BuiltInOptions {
  readonly mock?: MockOptions
  /** 部署级 Mastodon 应用凭据（缺省=不注册该渠道）/ the deployment's Mastodon app credentials (absent = the channel is not registered) */
  readonly mastodon?: MastodonOptions
}
