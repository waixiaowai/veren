/**
 * Vitest configuration for the content-schedule panel package.
 *
 * The shared environment stays `node`; component specs would opt into the DOM
 * per file with a `// @vitest-environment jsdom` pragma, matching the Client
 * test convention in the checkout. This package ships DOM-free specs (copy
 * parity, gateway envelopes, moment formatting, keyboard intents), so no DOM
 * library is part of its dependency set.
 *
 * 内容排期面板包的 Vitest 配置。
 *
 * 共享环境保持 `node`；组件测试按检出仓库的客户端测试约定，在文件首行用
 * `// @vitest-environment jsdom` 单独切换。本包只有不依赖 DOM 的 spec（文案一致性、
 * 网关信封、时刻格式化、键盘意图），因此 DOM 相关依赖不进入本包依赖表。
 */
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/**/*.spec.ts', 'tests/**/*.spec.tsx'],
    environment: 'node',
  },
})
