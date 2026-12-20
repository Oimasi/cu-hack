<script setup lang="ts">
import { ref } from 'vue'
import { COMMAND_HINTS, parseCommands, type Action } from '../commands'
import type { Apartment } from '../types'
import VoiceButton from './VoiceButton.vue'

const props = defineProps<{ apt: Apartment }>()
const emit = defineEmits<{ run: [actions: Action[]] }>()

const text = ref('')
const focused = ref(false)
function onOut(e: FocusEvent) { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) focused.value = false }
const said = ref<string[]>([])
const missed = ref<string[]>([])
const voiceErr = ref('')
let fade = 0

function run(src = text.value) {
  if (!src.trim()) return
  const p = parseCommands(src, props.apt)
  said.value = p.said
  missed.value = p.missed
  if (p.actions.length) emit('run', p.actions)
  text.value = ''
  clearTimeout(fade)
  fade = window.setTimeout(() => { said.value = []; missed.value = [] }, 6000)
}
</script>

<template>
  <div class="cmd" :class="{ focused }" @focusin="focused = true" @focusout="onOut">
    <div v-if="said.length || missed.length || voiceErr" class="feedback" aria-live="polite">
      <span v-for="s in said" :key="s" class="chip chip--live">{{ s }}</span>
      <span v-for="m in missed" :key="m" class="chip chip--bad">Не понял: «{{ m }}»</span>
      <span v-if="voiceErr" class="chip chip--bad">{{ voiceErr }}</span>
    </div>
    <form class="bar" @submit.prevent="run()">
      <VoiceButton @text="t => (text = t)" @final="t => run(t)" @error="e => (voiceErr = e)" />
      <input v-model="text" class="field" :placeholder="`Скажите или напишите, например «${COMMAND_HINTS[1]}»`"
             aria-label="Команда для планировки" enterkeyhint="send" />
      <button class="btn btn--primary btn--small" :disabled="!text.trim()">Сделать</button>
    </form>
    <div class="hints">
      <button v-for="h in COMMAND_HINTS.slice(1)" :key="h" type="button" class="hint" @click="run(h)">{{ h }}</button>
    </div>
  </div>
</template>

<style scoped>
.cmd { display: grid; gap: 6px; pointer-events: none; }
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
