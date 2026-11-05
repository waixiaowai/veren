import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

const here = resolve(fileURLToPath(new URL('.', import.meta.url)))

export default defineConfig({
  resolve: {
    alias: {
      '@veren/forum-domain': resolve(here, '../forum-domain/src/index.ts'),
      '@veren/forum-config': resolve(here, '../forum-config/src/index.ts'),
      '@veren/forum-access': resolve(here, '../forum-access/src/index.ts'),
      '@veren/forum-trust': resolve(here, '../forum-trust/src/index.ts'),
      '@veren/forum-account': resolve(here, '../forum-account/src/index.ts'),
      '@veren/forum-growth': resolve(here, '../forum-growth/src/index.ts'),
      '@veren/forum-publish': resolve(here, '../forum-publish/src/index.ts'),
    },
  },
  test: {
    include: ['tests/**/*.spec.ts'],
    environment: 'node',
  },
})
