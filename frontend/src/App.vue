<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { generate, interpret, type GenerateItem } from './api'
import StartScreen from './components/StartScreen.vue'
import Workspace from './components/Workspace.vue'
import { decodePlan } from './share'
import {
  addPending, addShared, enqueue, finishPending, liveHandler, loadBatch, parseBatch, state, toast, type AptState, type Source,
} from './store'
import type { Answer, StreamEvent } from './api'
import type { Apartment, Batch, GenerateResponse } from './types'

const view = ref<'start' | 'work'>('start')
const busy = ref(false)
const phase = ref('')
const error = ref('')

function onBatch(b: Batch | string, name: string) {
  error.value = ''
  try {
    const batch = typeof b === 'string' ? parseBatch(b) : parseBatch(JSON.stringify(b))
    loadBatch(batch, name)
    view.value = 'work'
  } catch (e) {
    error.value = `Файл не подходит: ${(e as Error).message}. Нужен batch.json формата Метраж 1.`
  }
}

function onSolve(apt: Apartment) {
  error.value = ''
  if (!state.batchName) state.batchName = 'Мои квартиры'
  enqueue(apt)
  view.value = 'work'
}

/** /generate и /interpret: как только сервер прислал квартиру — показываем сборку. */
async function runBuild(source: Source, request: (onEvent: (e: StreamEvent) => void) => Promise<GenerateResponse & { warnings?: string[] }>) {
  error.value = ''
  busy.value = true
  phase.value = source === 'interpret' ? 'Распознаём описание' : 'Придумываем квартиру'
  let st: AptState | null = null
  try {
    const r = await request(e => {
      if (e.type === 'start') phase.value = source === 'interpret' ? 'Запрос принят, распознаём' : 'Запрос принят'
      if (e.type === 'apartment' && !st) {
        st = addPending(e.apartment, source)
        if (!state.batchName) state.batchName = 'Мои квартиры'
        view.value = 'work'
      } else if (st) liveHandler(st)(e)
    })
    if (!st) {
      st = addPending(r.apartment, source)
      if (!state.batchName) state.batchName = 'Мои квартиры'
    }
    finishPending(st, r.apartment, r.result, r.reports, r.warnings ?? [])
    view.value = 'work'
    if (r.warnings?.length) toast('Проверьте размеры: есть замечания распознавания')
  } catch (e) {
    const msg = (e as Error).message
    if (st) {
      const s = st as AptState
      s.status = 'error'; s.error = msg
    }
    if (source === 'interpret' || !st) {
      error.value = msg
      view.value = 'start'
    }
  } finally {
    busy.value = false
    phase.value = ''
  }
}

function onInterpret(text: string, image: string | undefined, answers: Answer[]) {
  runBuild('interpret', on => interpret(text, image, answers, on))
}
function onGenerate(items: GenerateItem[]) { runBuild('generate', on => generate(items, on)) }

// Ссылка «поделиться»: #plan=...
onMounted(async () => {
  const m = location.hash.match(/^#plan=(.+)$/)
  if (!m) return
  try {
    const p = await decodePlan(m[1])
    state.batchName = 'Планировка по ссылке'
    addShared(p.apt, p.result)
    view.value = 'work'
  } catch {
    error.value = 'Ссылка на планировку повреждена. Попросите отправить её ещё раз.'
  }
  history.replaceState(null, '', location.pathname)
})
</script>

<template>
  <!-- До конца стрима сохраняем форму на случай обрыва после первого события apartment. -->
  <StartScreen v-if="view === 'start' || busy" v-show="view === 'start'" :busy="busy" :phase="phase" :error="error"
               :has-work="state.apartments.length > 0" @clear-error="error = ''"
               @batch="onBatch" @interpret="onInterpret" @solve="onSolve" @generate="onGenerate" @back="view = 'work'" />
  <Workspace v-if="view === 'work'" @add="view = 'start'" />
  <div class="toast" :class="{ on: !!state.toast }" role="status" aria-live="polite">{{ state.toast }}</div>
</template>

<style>
.toast {
  position: fixed; left: 50%; bottom: 22px; transform: translate(-50%, 20px); opacity: 0; pointer-events: none;
  background: var(--ink); color: var(--board); padding: 10px 18px; border-radius: 999px; font-weight: 500; font-size: 14px;
  transition: opacity .2s, transform .2s; z-index: 50; max-width: calc(100vw - 24px);
}
.toast.on { opacity: 1; transform: translate(-50%, 0); }
</style>
