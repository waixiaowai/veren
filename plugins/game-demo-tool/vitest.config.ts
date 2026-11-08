import { defineConfig } from 'vitest/config'

/**
 * Unit test config: the package-level `tests/*.spec.ts` files, no host needed.
 * 单元测试配置：包级 `tests/*.spec.ts`，不需要宿主。
 */
export default defineConfig({
  test: {
    include: ['tests/**/*.spec.ts'],
    environment: 'node',
  },
})
