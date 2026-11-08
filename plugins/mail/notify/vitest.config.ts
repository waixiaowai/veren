/**
 * Vitest configuration for the mail notify package.
 *
 * The specs drive real cordis contexts with a fake mail service, so they need
 * no storage domain, no network, and no host profile. They run in forked
 * workers beside other gate processes and must stay concurrency-safe.
 *
 * 邮件自动通知包的 Vitest 配置。
 *
 * 这些 spec 用真实 cordis 上下文配一个假邮件服务，因此不需要存储域、网络或宿主 profile。
 * 它们在独立 worker 中与其它门禁进程并发运行，必须保持并发安全。
 */

import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/**/*.spec.ts'],
    environment: 'node',
  },
})
