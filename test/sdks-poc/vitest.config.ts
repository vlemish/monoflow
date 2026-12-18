import { defineConfig } from 'vitest/config';

// Editor discovery and the default CLI must stay offline.
export default defineConfig({ test: { include: ['unit/**/*.test.ts'] } });
