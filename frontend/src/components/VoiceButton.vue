<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { listen, voiceSupported } from '../voice'

const emit = defineEmits<{ text: [t: string]; final: [t: string]; error: [msg: string] }>()
const on = ref(false)
let stop: (() => void) | null = null

function toggle() {
  if (on.value) { stop?.(); return }
  on.value = true
  let last = ''
  stop = listen(
    (t, final) => { last = t; emit('text', t); if (final) emit('final', t) },
    err => { on.value = false; stop = null; if (err) emit('error', err); else if (last) emit('final', last) },
  )
}
onBeforeUnmount(() => stop?.())
</script>

<template>
  <button type="button" class="mic" :class="{ on }" :aria-pressed="on"
          :title="voiceSupported ? 'Сказать голосом' : 'Голосовой ввод работает в Chrome, Edge и Safari'"
          :aria-label="on ? 'Остановить запись' : 'Сказать голосом'" @click="toggle">
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
      <path d="M6 11a6 6 0 0 0 12 0M12 17v4M8.5 21h7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
    </svg>
    <span v-if="on" class="ring" />
  </button>
</template>

<style scoped>
.mic {
  position: relative; flex: none; width: 42px; height: 42px; border-radius: 50%; border: 1.5px solid var(--ink);
  background: var(--board); display: grid; place-items: center; cursor: pointer; transition: background .15s, color .15s;
}
.mic:hover { background: var(--ink); color: var(--board); }
.mic.on { background: var(--signal); border-color: var(--signal); color: #fff; }
.ring { position: absolute; inset: -6px; border-radius: 50%; border: 2px solid var(--signal); animation: ping 1.2s ease-out infinite; }
@keyframes ping { from { opacity: .9; transform: scale(.85); } to { opacity: 0; transform: scale(1.35); } }
</style>
