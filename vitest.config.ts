import { defineConfig } from 'vitest/config';
const ci = process.env.CI === 'true';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    isolate: true,
    fsModuleCache: !ci,
    maxWorkers: 2,
    hookTimeout: 30000,
    testTimeout: 15000,
    env: { EXECUTION_MODE: 'dry-run', ENABLE_LIVE_TESTNET_TESTS: 'false', ENABLE_MAINNET: 'false' },
    coverage: {
      provider: 'v8',
      // Vitest recreates the report directory. The CI tmpfs mount itself must stay in place.
      reportsDirectory: ci ? 'coverage/vitest' : 'coverage',
      include: ['packages/**/*.ts', 'apps/**/*.ts'],
      reporter: ['text', 'json-summary', 'html'],
    },
  },
});
