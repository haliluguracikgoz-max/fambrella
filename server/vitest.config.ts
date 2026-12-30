import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    globalSetup: './src/testing/setup.ts',
    pool: 'threads',
    maxWorkers: 4,
    // Every file makes its own server and database, so the files can share the loaded code. Much faster.
    isolate: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
