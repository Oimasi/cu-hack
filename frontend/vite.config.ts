import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

const page = (p: string) => decodeURIComponent(new URL(p, import.meta.url).pathname)

export default defineConfig({
  plugins: [vue()],
  // Vue-студия живёт рядом с превью команды: /studio/
  build: { rollupOptions: { input: { main: page('index.html'), studio: page('studio/index.html') } } },
  server: {
    proxy: { '/api': 'http://127.0.0.1:8000' },
    // стартовый набор организаторов лежит в docs/
    fs: { allow: ['..'] },
  },
})
