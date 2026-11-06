import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

const here = resolve(fileURLToPath(new URL('.', import.meta.url)))

export default defineConfig({
  resolve: {
    alias: {
      '@veren/economy-domain': resolve(here, '../../packages/economy-domain/src/index.ts'),
      '@veren/economy-store': resolve(here, '../../packages/economy-store/src/index.ts'),
      '@veren/orm/cordis': resolve(here, '../../packages/orm/src/adapters/cordis.ts'),
      '@veren/orm/driver/sqlite': resolve(here, '../../packages/orm/src/driver/sqlite.ts'),
      '@veren/orm': resolve(here, '../../packages/orm/src/index.ts'),
    },
  },
  test: {
    include: ['tests/**/*.spec.ts'],
    environment: 'node',
  },
})
