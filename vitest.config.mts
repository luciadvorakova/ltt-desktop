import { defineConfig } from 'vitest/config'

// Unit tests only. E2E tests live in tests/ and run with Playwright (`npm test`).
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
  },
})
