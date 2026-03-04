import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    testTimeout: 60000,
    hookTimeout: 10000,
    teardownTimeout: 5000,
    include: [
      'tests/**/*.test.js'
    ],
    exclude: [
      'node_modules/**',
      'dist/**',
      'lib/**',
      'cdk.out/**'
    ],
    setupFiles: ['./tests/setup.js'],
    pool: 'forks',
    poolOptions: {
      forks: {
        singleFork: true
      }
    }
  }
});