import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    restoreMocks: true,
    hookTimeout: 30_000,
    testTimeout: 30_000,
  },
})
