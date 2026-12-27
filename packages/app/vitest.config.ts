import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['**/*.test.ts'],
    alias: { '@/': new URL('./', import.meta.url).pathname },
    exclude: ['node_modules', '.expo'],
  },
})
