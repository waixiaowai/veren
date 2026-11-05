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
      '@veren/forum-bootstrap': resolve(here, '../forum-bootstrap/src/index.ts'),
    },
  },
  test: {
    include: ['tests/**/*.spec.ts'],
    environment: 'node',
  },
})
