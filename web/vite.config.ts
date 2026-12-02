import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath, URL } from 'node:url';

/**
 * 前端构建配置。
 * 组件库位于 web/src/components（零第三方 UI 依赖），通过别名 @ds 全站复用。
 */
export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@ds': fileURLToPath(new URL('./src/components', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    proxy: {
      // 后端未启动时请求会失败，前端自动降级到内置 Mock 数据（见 src/api/mock.ts）
      '/api': { target: 'http://127.0.0.1:3000', changeOrigin: true },
      // WebSocket 实时通道（Socket.IO），未连上时前端回落到静态演示数据
      '/socket.io': { target: 'http://127.0.0.1:3000', ws: true, changeOrigin: true },
    },
  },
});
