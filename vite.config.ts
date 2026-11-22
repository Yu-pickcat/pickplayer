import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    sourcemap: true,
  },
  // 仅开发期使用：源站作品接口会检查 Origin，浏览器直连会被 403，本地用代理绕开
  server: {
    proxy: {
      '/pp-api': {
        target: 'https://api-creation.codemao.cn',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/pp-api/, ''),
        headers: {
          Referer: 'https://player.codemao.cn/',
        },
      },
    },
  },
});
