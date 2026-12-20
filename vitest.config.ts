import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        // The command-line tool, the stores and the local program of the dashboard.
        test: {
          name: 'node',
          environment: 'node',
          include: ['src/**/*.test.ts'],
          exclude: [
            'src/dashboard/page/**',
            'src/dashboard/smoke/**',
            'node_modules/**',
            'dist/**',
          ],
        },
      },
      {
        // The views of the dashboard page, drawn as components on fixed project snapshots.
        test: {
          name: 'page',
          environment: 'jsdom',
          include: ['src/dashboard/page/**/*.test.{ts,tsx}'],
          setupFiles: ['src/dashboard/page/test-setup.ts'],
        },
      },
    ],
  },
});
