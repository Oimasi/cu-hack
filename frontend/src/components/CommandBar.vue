<script setup lang="ts">
import { ref } from 'vue'
import { COMMAND_HINTS } from '../commands'
import VoiceButton from './VoiceButton.vue'

const props = defineProps<{ execute: (text: string) => Promise<string[]> }>()

const text = ref('')
const focused = ref(false)
function onOut(e: FocusEvent) { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) focused.value = false }
const said = ref<string[]>([])
const error = ref('')
const busy = ref(false)
let fade = 0

async function run(src = text.value) {
  if (busy.value || !src.trim()) return
  clearTimeout(fade)
  text.value = src
  busy.value = true
  said.value = []
  error.value = ''
  try {
    said.value = await props.execute(src.trim())
    if (text.value === src) text.value = ''
    fade = window.setTimeout(() => { said.value = [] }, 6000)
  } catch (e) {
    error.value = e instanceof TypeError ? 'Нет связи с сервисом команд.' : e instanceof Error && e.name !== 'TimeoutError' ? e.message : 'Сервис команд не ответил вовремя.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="cmd" :class="{ focused }" @focusin="focused = true" @focusout="onOut">
    <div v-if="said.length || error || busy" class="feedback" aria-live="polite">
      <span v-if="busy" class="chip chip--live">Разбираю команду…</span>
      <span v-for="(s, i) in said" :key="i" class="chip chip--live">{{ s }}</span>
      <span v-if="error" class="chip chip--bad">{{ error }}</span>
    </div>
    <form class="bar" @submit.prevent="run()">
      <VoiceButton :disabled="busy" @text="t => (text = t)" @final="t => text === t && run(t)" @error="e => (error = e)" />
      <input v-model="text" class="field" :placeholder="`Скажите или напишите, например «${COMMAND_HINTS[1]}»`"
             aria-label="Команда для планировки" enterkeyhint="send" />
      <button class="btn btn--primary btn--small" :disabled="busy || !text.trim()">Сделать</button>
    </form>
    <div class="hints">
      <button v-for="h in COMMAND_HINTS.slice(1)" :key="h" type="button" class="hint" :disabled="busy" @click="run(h)">{{ h }}</button>
    </div>
  </div>
</template>

<style scoped>
.cmd { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; pointer-events: none; }
.feedback .chip { white-space: normal; overflow-wrap: anywhere; }
.cmd > * { pointer-events: auto; }
.feedback { display: flex; flex-wrap: wrap; gap: 6px; justify-self: start; }
.bar {
  display: flex; align-items: center; gap: 8px; padding: 6px 6px 6px 6px; border-radius: 999px;
  background: rgb(251 251 248 / .94); backdrop-filter: blur(10px); box-shadow: var(--shadow); border: 1.5px solid var(--ink);
}
.field { flex: 1; min-width: 0; border: 0; background: transparent; padding: 8px 4px; font-size: 15px; }
.field:focus { outline: none; }
.hints { display: none; }
.cmd.focused .hints { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; padding: 0 4px; }
.hint {
  flex: none; border: 0; border-radius: 999px; padding: 4px 10px; font-size: 12.5px; cursor: pointer;
  background: rgb(251 251 248 / .8); color: var(--ink-2);
}
.hint:hover { background: var(--ink); color: var(--board); }
</style>
