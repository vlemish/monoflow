import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['integration/*.live.ts'],
    fileParallelism: false,
    testTimeout: 150_000,
    hookTimeout: 30_000,
    retry: 0,
  },
});
