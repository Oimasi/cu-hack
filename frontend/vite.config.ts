import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

const page = (p: string) => decodeURIComponent(new URL(p, import.meta.url).pathname)

export default defineConfig({
  plugins: [vue()],
  // главная — превью команды (frontend/index.html → /preview/*), Vue-студия — /studio/
  build: {
    rolldownOptions: {
      input: { main: page('index.html'), studio: page('studio/index.html') },
      output: {
        codeSplitting: {
          groups: [{ name: 'three-core', test: /\/three\/build\/three\.core\.js$/ }],
        },
      },
    },
  },
  server: {
    proxy: { '/api': 'http://127.0.0.1:8000' },
    // стартовый набор организаторов лежит в docs/
    fs: { allow: ['..'] },
  },
})
