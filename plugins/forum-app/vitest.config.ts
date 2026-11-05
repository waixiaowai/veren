/**
 * Vitest configuration for the forum application layer.
 *
 * TSX pages use the prompt-core JSX runtime, so the bundler is told to use it and
 * the host package is aliased to its TypeScript sources (its shipped `dist/` carries
 * no declarations). Type checking and the test run therefore read the very same
 * files.
 *
 * 论坛应用层的 Vitest 配置。
 *
 * TSX 页面使用 prompt-core 的 JSX 运行时，因此告诉打包器用它；宿主包被别名到它的 TypeScript 源码（其交付的
 * `dist/` 不带声明）。因此类型检查与测试运行读的是同一批文件。
 */

import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import ts from 'typescript'
import { defineConfig } from 'vitest/config'

const here = resolve(fileURLToPath(new URL('.', import.meta.url)))

/** The roots whose sources are lowered with the same options the build uses. 用与构建相同选项降级的源码根。 */
const sourceRoots = [resolve(here, 'src'), resolve(here, '../forum/src')].map(root => root.replaceAll('\\', '/'))

const lowerTypeScript = {
  name: 'forum-app:lower-typescript',
  enforce: 'pre' as const,
  transform(code: string, id: string): { code: string; map: null } | undefined {
    const path = id.split('?')[0]?.replaceAll('\\', '/') ?? ''
    if (!sourceRoots.some(root => path.startsWith(`${root}/`))
      || (!path.endsWith('.ts') && !path.endsWith('.tsx'))
    ) return undefined
    return {
      code: ts.transpileModule(code, {
        compilerOptions: {
          target: ts.ScriptTarget.ES2024,
          module: ts.ModuleKind.ESNext,
          moduleResolution: ts.ModuleResolutionKind.Bundler,
          isolatedModules: true,
          allowImportingTsExtensions: true,
          rewriteRelativeImportExtensions: true,
          jsx: ts.JsxEmit.ReactJSX,
          jsxImportSource: '@veren/prompt-core',
        },
        fileName: path,
      }).outputText,
      map: null,
    }
  },
}

export default defineConfig({
  plugins: [lowerTypeScript],
  resolve: {
    alias: [
      { find: /^@veren\/forum$/, replacement: resolve(here, '../forum/src/index.ts').replaceAll('\\', '/') },
      { find: /^@veren\/prompt-page$/, replacement: resolve(here, '../../packages/prompt-page/src/index.ts').replaceAll('\\', '/') },
      { find: /^@veren\/prompt-core$/, replacement: resolve(here, '../../packages/prompt-core/src/index.ts').replaceAll('\\', '/') },
      { find: /^@veren\/app-registry$/, replacement: resolve(here, '../app-registry/src/index.ts').replaceAll('\\', '/') },
    ],
  },
  test: {
    include: ['tests/**/*.spec.ts'],
    environment: 'node',
  },
})
