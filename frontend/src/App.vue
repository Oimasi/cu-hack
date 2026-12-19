<script setup lang="ts">
import { onMounted, ref } from 'vue'

const release = ref('')
const failed = ref(false)

onMounted(async () => {
  try {
    const response = await fetch('/api/health', { signal: AbortSignal.timeout(5000) })
    const data = await response.json()
    if (!response.ok || data.status !== 'ok' || typeof data.release !== 'string') throw Error()
  } catch {
    failed.value = true
    return
  }
  release.value = import.meta.env.PROD ? '—' : 'local'
  if (import.meta.env.PROD) {
    const version = await fetch('/version.txt', { signal: AbortSignal.timeout(3000) })
      .then(response => response.ok ? response.text() : '')
      .catch(() => '')
    if (/^[0-9a-f]{40}$/.test(version.trim())) release.value = version.slice(0, 7)
  }
})
</script>

<template>
  <main>
    <h1>CU<span>/</span>Hack</h1>
    <p role="status">
      <template v-if="failed">API недоступен. Обновите страницу.</template>
      <template v-else-if="release">API работает · сайт {{ release }}</template>
      <template v-else>Проверяем API…</template>
    </p>
  </main>
</template>

<style>
body { margin: 0; background: #101214; color: #fafafa; font-family: system-ui, sans-serif; }
main { display: grid; place-content: center; min-height: 100svh; text-align: center; }
h1 { margin: 0; font-size: clamp(3rem, 14vw, 9rem); letter-spacing: -.075em; }
span { color: #b3fa5a; }
p { color: #c1c6ca; font: 1rem monospace; }
</style>
