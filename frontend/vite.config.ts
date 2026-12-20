import vue from '@vitejs/plugin-vue'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [vue()],
  // Vue-студия живёт рядом с превью команды: /studio/
  build: { rollupOptions: { input: { main: resolve(__dirname, 'index.html'), studio: resolve(__dirname, 'studio/index.html') } } },
  server: {
    proxy: { '/api': 'http://127.0.0.1:8000' },
    // стартовый набор организаторов лежит в docs/
    fs: { allow: ['..'] },
  },
})
