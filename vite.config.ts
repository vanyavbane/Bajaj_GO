import { defineConfig } from 'vite';

export default defineConfig({
  resolve: {
    alias: {
      js: './js',
      css: './css',
    },
  },
});
