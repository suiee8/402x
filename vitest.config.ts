import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    isolate: true,
    maxWorkers: 2,
    hookTimeout: 30000,
    testTimeout: 15000,
    env: { EXECUTION_MODE: 'dry-run', ENABLE_LIVE_TESTNET_TESTS: 'false', ENABLE_MAINNET: 'false' },
    coverage: {
      provider: 'v8',
      include: ['packages/**/*.ts', 'apps/**/*.ts'],
      reporter: ['text', 'json-summary', 'html'],
    },
  },
});
