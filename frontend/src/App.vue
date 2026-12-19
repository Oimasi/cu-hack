<script setup lang="ts">
import { onMounted, ref } from 'vue'

const release = ref(import.meta.env.PROD ? '' : 'local')
const status = ref('Проверяем API…')

onMounted(async () => {
  if (import.meta.env.PROD) {
    fetch('/version.txt', { signal: AbortSignal.timeout(3000) })
      .then(response => response.ok ? response.text() : '')
      .then(sha => { if (/^[0-9a-f]{40}$/.test(sha.trim())) release.value = sha.slice(0, 7) })
      .catch(() => { release.value = 'версия неизвестна' })
  }
  try {
    const response = await fetch('/api/health', { signal: AbortSignal.timeout(5000) })
    const data = await response.json()
    if (!response.ok || data.status !== 'ok') throw Error()
    status.value = 'API работает'
  } catch {
    status.value = 'API недоступен. Обновите страницу.'
  }
})
</script>

<template>
  <main>
    <h1>CU<span>/</span>Hack</h1>
    <p role="status">{{ status }}<template v-if="release"> · {{ release }}</template></p>
  </main>
</template>

<style>
body { margin: 0; background: #101214; color: #fafafa; font-family: system-ui, sans-serif; }
main { display: grid; place-content: center; min-height: 100svh; text-align: center; }
h1 { margin: 0; font-size: clamp(3rem, 14vw, 9rem); letter-spacing: -.075em; }
span { color: #b3fa5a; }
p { color: #c1c6ca; font: 1rem monospace; }
</style>
