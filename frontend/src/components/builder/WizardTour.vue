<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue'

const props = defineProps<{ root: HTMLElement }>()
const step = defineModel<number>({ required: true })
const emit = defineEmits<{ close: [] }>()
const tips = [
  ['Форма', 'Выберите похожий план и укажите размеры в метрах. Можно двигать ползунки.'],
  ['Комнаты', 'Выберите число комнат. Потяните за перегородку на плане, чтобы изменить площадь.'],
  ['Окна и дверь', 'Выберите окно или вход и нажмите на внешнюю стену. Нажмите ещё раз, чтобы убрать.'],
  ['Проверка', 'Сверьте площади и вход. Когда всё готово, переходите к выбору мебели.'],
]
const dialog = ref<HTMLDialogElement>()
const card = ref<HTMLElement>()
const spot = ref<Record<string, string>>({})
const position = ref<Record<string, string>>({})
function measure() {
  const target = props.root.querySelector('[data-tour]')
  if (!target || !card.value) return
  const rect = target.getBoundingClientRect()
  const { width, height } = card.value.getBoundingClientRect()
  const top = rect.bottom + height + 24 < innerHeight ? rect.bottom + 18 : rect.top - height - 18
  const left = (rect.left + rect.right - width) / 2
  spot.value = { top: rect.top - 6 + 'px', left: rect.left - 6 + 'px', width: rect.width + 12 + 'px', height: rect.height + 12 + 'px' }
  position.value = { top: Math.max(8, top) + 'px', left: Math.max(12, Math.min(innerWidth - width - 12, left)) + 'px' }
}
async function show() {
  await nextTick()
  props.root.querySelector('[data-tour]')?.scrollIntoView({ block: 'nearest' })
  measure()
}
onMounted(() => {
  dialog.value!.showModal()
  show()
  window.addEventListener('resize', measure)
  window.addEventListener('scroll', measure, true)
})
watch(step, show)
onUnmounted(() => {
  window.removeEventListener('resize', measure)
  window.removeEventListener('scroll', measure, true)
})
</script>

<template>
  <dialog ref="dialog" aria-label="Как это работает" @keydown.esc.stop.prevent="emit('close')" @cancel.prevent="emit('close')">
    <div class="spot" :style="spot" />
    <section ref="card" :style="position">
      <div aria-live="polite">
        <h3>{{ step + 1 }} из 4 · {{ tips[step][0] }}</h3>
        <p>{{ tips[step][1] }}</p>
      </div>
      <div class="buttons">
        <button class="btn btn--quiet" @click="emit('close')">Пропустить</button>
        <button class="btn btn--primary" autofocus @click="step === 3 ? emit('close') : step++">{{ step === 3 ? 'Понятно' : 'Дальше' }}</button>
      </div>
    </section>
  </dialog>
</template>

<style scoped>
dialog, dialog::backdrop { background: transparent; }
dialog { border: 0; color: var(--ink); width: 100%; height: 100%; max-width: none; max-height: none; padding: 0; overflow: hidden; overscroll-behavior: contain; touch-action: none; }
.spot, section { position: fixed; border-radius: var(--r-l); }
.spot { box-shadow: 0 0 0 100vmax color-mix(in srgb, var(--ink) 62%, transparent); outline: 3px solid var(--board); }
section { width: min(340px, 100vw - 24px); background: var(--board); padding: 20px; box-shadow: var(--shadow); }
h3 { font-size: 17px; }
p { margin: 10px 0 18px; }
.buttons { display: flex; justify-content: space-between; }
</style>
