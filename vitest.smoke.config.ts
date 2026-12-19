import { defineConfig } from 'vitest/config';

// The one test in a real browser, run by `npm run test:smoke`. It is not part of `npm test`.
export default defineConfig({
  test: {
    name: 'smoke',
    environment: 'node',
    include: ['src/dashboard/smoke/**/*.smoke.test.ts'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
