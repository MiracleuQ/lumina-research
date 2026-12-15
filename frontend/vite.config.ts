import { defineConfig } from 'vite';

// 后端 FastAPI 运行在 8000 端口；开发态通过 proxy 转发 /api，避免跨域。
export default defineConfig({
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
  },
});
