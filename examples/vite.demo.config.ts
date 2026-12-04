import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

// 把 14 个 Demo 分别打包成独立 HTML，输出到站点资源目录
const here = fileURLToPath(new URL('.', import.meta.url));
const ids = [
  "counter",
  "profile-form",
  "hook-lab",
  "context-cart",
  "async-users",
  "performance",
  "concurrent-search",
  "source-lab",
  "state-queue",
  "fiber-tree",
  "reconcile-keys",
  "commit-phases",
  "scheduler",
  "suspense-lab"
];

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    outDir: resolve(here, '../site-assets/demos'),
    emptyOutDir: true,
    rollupOptions: {
      input: Object.fromEntries(
        ids.map((id) => [id, resolve(here, `demo-${id}.html`)]),
      ),
    },
  },
});
