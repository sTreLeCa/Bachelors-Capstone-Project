import { defineConfig } from 'vitest/config';
import { fileURLToPath, URL } from 'url';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@repo/core': fileURLToPath(new URL('../../packages/core/src/index.ts', import.meta.url)),
      '@repo/db': fileURLToPath(new URL('../../packages/db/src/index.ts', import.meta.url)),
      '@repo/retell': fileURLToPath(
        new URL('../../packages/integrations/retell/src/index.ts', import.meta.url),
      ),
    },
  },
});
