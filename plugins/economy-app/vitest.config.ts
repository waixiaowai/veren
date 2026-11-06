/**
 * 经济应用的 Vitest 配置：TSX 页面使用 prompt-core 的 JSX 运行时；工作区兄弟包
 * 一律别名到源码（与类型检查钉同一份 API），其中 economy 只被类型引用，别名保证
 * 说明符可解析、不加载服务实现。
 * Vitest configuration for the economy app: TSX pages use the prompt-core JSX
 * runtime, and every workspace sibling is aliased to its sources (the same API
 * the checker pins to); @veren/economy is referenced by types only, so the alias
 * keeps the specifier resolvable without loading the service implementation.
 * @module @veren/economy-app
 */
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

const here = resolve(fileURLToPath(new URL('.', import.meta.url)))
const source = (path: string): string => resolve(here, path).replaceAll('\\', '/')

export default defineConfig({
  esbuild: {
    jsx: 'automatic',
    jsxImportSource: '@veren/prompt-core',
  },
  resolve: {
    alias: [
      // JSX 运行时子路径必须排在裸包别名之前（数组按序命中）
      // / the JSX-runtime subpath must precede the bare-package alias
      { find: /^@veren\/prompt-core\/jsx-runtime$/, replacement: source('../../packages/prompt-core/src/jsx-runtime.ts') },
      { find: /^@veren\/prompt-core\/jsx-dev-runtime$/, replacement: source('../../packages/prompt-core/src/jsx-runtime.ts') },
      { find: /^@veren\/prompt-core$/, replacement: source('../../packages/prompt-core/src/index.ts') },
      { find: /^@veren\/prompt-page$/, replacement: source('../../packages/prompt-page/src/index.ts') },
      { find: /^@veren\/economy-domain$/, replacement: source('../../packages/economy-domain/src/index.ts') },
      { find: /^@veren\/economy$/, replacement: source('../economy/src/index.ts') },
      { find: /^@veren\/app-registry$/, replacement: source('../app-registry/src/index.ts') },
      { find: /^@veren\/page-registry$/, replacement: source('../page-registry/src/index.ts') },
    ],
  },
  test: {
    include: ['tests/**/*.spec.ts'],
    environment: 'node',
  },
})
