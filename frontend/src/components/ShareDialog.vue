<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { download, exportResults, type AptState } from '../store'
import { shareUrl } from '../share'
import { totalArea, fmtArea } from '../geometry'
import type { Variant } from '../types'

const props = defineProps<{ st: AptState; variant: Variant; shot: string }>()
const emit = defineEmits<{ close: [] }>()

const url = ref('')
const card = ref('')
const copied = ref(false)
const err = ref('')
const dlg = ref<HTMLDialogElement>()
const VAR: Record<Variant, string> = { base: 'Без ремонта', remodel: 'С перепланировкой' }

/** Карточка для соцсетей: снимок макета, название и итог по пожеланиям. */
async function makeCard() {
  const img = new Image()
  img.src = props.shot
  await img.decode().catch(() => {})
  const W = 1600, H = 1000
  const c = document.createElement('canvas')
  c.width = W; c.height = H
  const x = c.getContext('2d')!
  x.fillStyle = '#e9ebe6'
  x.fillRect(0, 0, W, H)
  if (img.width) {
    const k = Math.max(W / img.width, (H - 160) / img.height)
    const w = img.width * k, h = img.height * k
    x.drawImage(img, (W - w) / 2, (H - 160 - h) / 2, w, h)
  }
  x.fillStyle = '#1f2326'
  x.fillRect(0, H - 160, W, 160)
  await document.fonts.ready
  x.fillStyle = '#fbfbf8'
  x.font = '600 56px "Unbounded Variable", sans-serif'
  x.fillText(props.st.apt.name, 56, H - 82)
  x.font = '500 28px "Onest Variable", sans-serif'
  x.fillStyle = '#b9c0c4'
  const r = props.st.reports[props.variant]
  const wishes = props.st.apt.wishes.length && r ? `, пожеланий ${r.wishes.filter(w => w.met).length} из ${props.st.apt.wishes.length}` : ''
  x.fillText(`${VAR[props.variant]}, ${fmtArea(totalArea(props.st.apt))}${wishes}`, 56, H - 36)
  x.textAlign = 'right'
  x.fillStyle = '#fbfbf8'
  x.font = '700 34px "Unbounded Variable", sans-serif'
  x.fillText('Метраж', W - 56, H - 64)
  card.value = c.toDataURL('image/png')
}

onMounted(async () => {
  dlg.value?.showModal()
  makeCard()
  try {
    if (!props.st.current) throw new Error()
    url.value = await shareUrl({ v: 1, apt: props.st.apt, result: props.st.current, variant: props.variant })
  } catch {
    err.value = 'Ссылку собрать не удалось: браузер не умеет сжимать данные.'
  }
})

async function copy() {
  await navigator.clipboard.writeText(url.value)
  copied.value = true
  setTimeout(() => (copied.value = false), 2000)
}

async function nativeShare() {
  const blob = await (await fetch(card.value)).blob()
  const file = new File([blob], `metrazh-${props.st.id}.png`, { type: 'image/png' })
  const data: ShareData = { title: `Метраж: ${props.st.apt.name}`, text: 'Смотри, как можно расставить мебель', url: url.value }
  if (navigator.canShare?.({ ...data, files: [file] })) data.files = [file]
  await navigator.share(data).catch(() => {})
}
const canShare = typeof navigator.share === 'function'
</script>

<template>
  <dialog ref="dlg" class="dlg" aria-labelledby="share-title" @close="emit('close')" @click.self="dlg?.close()">
    <div class="inner">
      <header>
        <h2 id="share-title">Поделиться планировкой</h2>
        <button class="btn btn--quiet btn--icon" aria-label="Закрыть" @click="dlg?.close()">✕</button>
      </header>
      <img v-if="card" :src="card" alt="Снимок планировки" class="card" />
      <div v-else class="card skeleton" />
      <div class="row">
        <button class="btn" :disabled="!card" @click="download(`metrazh-${st.id}.png`, card ? dataToBlob(card) : '', 'image/png')">Скачать снимок</button>
        <button v-if="canShare" class="btn" :disabled="!card" @click="nativeShare">Отправить друзьям</button>
      </div>
      <label class="field">Ссылка на эту версию, с ручными правками
        <span class="link">
          <input class="input" :value="url" readonly @focus="($event.target as HTMLInputElement).select()" />
          <button class="btn btn--primary" :disabled="!url" @click="copy">{{ copied ? 'Скопировано' : 'Скопировать' }}</button>
        </span>
      </label>
      <p v-if="err" class="err">{{ err }}</p>
      <p class="note">
        Для жюри отдельно: <button class="linklike" @click="download('results.json', exportResults())">results.json</button>
        с исходным автоматическим расчётом по всем квартирам, без ручных правок.
      </p>
    </div>
  </dialog>
</template>

<script lang="ts">
function dataToBlob(data: string): Blob {
  const [head, b64] = data.split(',')
  const bin = atob(b64)
  return new Blob([Uint8Array.from(bin, c => c.charCodeAt(0))], { type: head.slice(5).split(';')[0] })
}
</script>

<style scoped>
.dlg { border: 0; padding: 0; border-radius: var(--r-l); background: var(--board); color: var(--ink); width: min(720px, calc(100vw - 24px)); box-shadow: 0 30px 80px -20px rgb(0 0 0 / .45); }
.dlg::backdrop { background: rgb(31 35 38 / .45); backdrop-filter: blur(3px); }
.inner { display: grid; gap: 16px; padding: 20px; }
header { display: flex; justify-content: space-between; align-items: center; }
h2 { font-size: 22px; }
.card { width: 100%; aspect-ratio: 16 / 10; border-radius: var(--r-m); object-fit: cover; background: var(--paper); }
.skeleton { animation: sk 1.2s ease-in-out infinite; }
@keyframes sk { 50% { opacity: .6; } }
.row { display: flex; gap: 8px; flex-wrap: wrap; }
.link { display: flex; gap: 8px; }
.err { color: var(--signal); margin: 0; }
.note { margin: 0; font-size: 13px; color: var(--ink-2); }
.linklike { border: 0; background: none; padding: 0; color: var(--cobalt); font-weight: 600; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
</style>
