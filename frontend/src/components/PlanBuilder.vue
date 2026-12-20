<script setup lang="ts">
import { computed, onUnmounted, reactive, ref, shallowRef, watch } from 'vue'
import { CATALOG } from '../catalog'
import type { Apartment, Furniture, Wish } from '../types'
import PlanSvg from './PlanSvg.vue'
import VoiceButton from './VoiceButton.vue'

const props = defineProps<{ busy?: boolean; geometry: Apartment; embedded?: boolean }>()
const emit = defineEmits<{
  solve: [apt: Apartment]
  generate: [items: { name: string; size: [number, number]; count: number; required: boolean }[]]
  back: []
}>()

const counts = reactive<Record<string, number>>({ bed: 1, desk: 1, wardrobe: 1, armchair: 1 })
const optional = reactive<Record<string, boolean>>({ armchair: true })
const wishText = ref('')
const message = ref('')
const pending = shallowRef<AbortController>()

const furniture = computed<Furniture[]>(() => {
  const out: Furniture[] = []
  for (const c of CATALOG) {
    const n = counts[c.kind] ?? 0
    for (let i = 0; i < n; i++) {
      const stem = c.name[0].toUpperCase()
      let k = 1
      while (out.some(f => f.id === `${stem}${k}`)) k++
      out.push({ id: `${stem}${k}`, name: c.name, size: [...c.size], required: !optional[c.kind] })
    }
  }
  return out
})
const total = computed(() => furniture.value.length)

const draft = computed<Apartment>(() => ({ ...props.geometry, furniture: furniture.value, wishes: [] }))

function cancelRequest() {
  pending.value?.abort()
  pending.value = undefined
  message.value = ''
}
watch([wishText, draft, () => props.busy], cancelRequest, { deep: true })
onUnmounted(cancelRequest)

const presets: { name: string; hint: string; set: Record<string, number> }[] = [
  { name: 'Студия', hint: 'кровать, стол, шкаф, кресло', set: { bed: 1, desk: 1, wardrobe: 1, armchair: 1 } },
  { name: 'Для двоих', hint: 'кровать, 2 стола, шкаф, диван', set: { bed: 1, desk: 2, wardrobe: 1, sofa: 1 } },
  { name: 'Семья', hint: '2 кровати, диван, обеденный стол, шкаф', set: { single: 2, sofa: 1, dining: 1, wardrobe: 1, desk: 1 } },
  { name: 'Мастерская', hint: 'длинный стол, шкаф, кресло, стеллаж', set: { long: 1, wardrobe: 1, armchair: 1, shelving: 1 } },
]
const preset = ref(0)
for (const k of ['armchair', 'shelving', 'dresser', 'nightstand', 'piano']) optional[k] = true
function applyPreset(i: number) {
  preset.value = i
  for (const c of CATALOG) counts[c.kind] = presets[i].set[c.kind] ?? 0
}

function bump(kind: string, d: number) {
  const next = Math.max(0, Math.min(4, (counts[kind] ?? 0) + d))
  if (d > 0 && total.value >= 14) return
  counts[kind] = next
}

async function submit() {
  const text = wishText.value.trim()
  const apartment = draft.value
  if (!text) return emit('solve', apartment)

  const request = new AbortController()
  pending.value = request
  message.value = ''
  try {
    const response = await fetch('/api/wishes', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, apartment }),
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(30000)]),
    })
    const data = await response.json()
    if (request.signal.aborted) return
    if (!response.ok) {
      const detail = data?.detail?.message ?? data?.detail ?? data?.message
      if (typeof detail !== 'string' || !detail.trim()) throw new Error()
      message.value = detail
      return
    }
    const wishes: Wish[] = data?.wishes
    if (!Array.isArray(wishes) || !wishes.every(w => typeof w?.id === 'string'
      && ['near_window', 'same_room', 'separate', 'exclusive_room'].includes(w.type)
      && Array.isArray(w.items) && w.items.length && w.items.every(id => apartment.furniture.some(f => f.id === id)))) {
      throw new Error()
    }
    if (!wishes.length) {
      message.value = typeof data.message === 'string' && data.message.trim()
        ? data.message : 'Уточните, какую мебель и где поставить. Например: «Стол у окна».'
      return
    }
    emit('solve', { ...apartment, wishes })
  } catch {
    if (!request.signal.aborted) message.value = 'Не удалось проверить пожелания. Нажмите «Расставить мебель» ещё раз.'
  } finally {
    if (pending.value === request) pending.value = undefined
  }
}
function onlyFurniture() {
  emit('generate', CATALOG.filter(c => counts[c.kind]).map(c => ({
    name: c.name, size: [...c.size] as [number, number], count: counts[c.kind], required: !optional[c.kind],
  })))
}
</script>

<template>
  <div class="builder">
    <div class="preview" aria-hidden="false">
      <PlanSvg :apt="draft" :plan="null" variant="base" :editable="false" />
      <button class="btn btn--small edit" @click="cancelRequest(); emit('back')">Изменить план</button>
    </div>

    <div class="form">
      <fieldset>
        <legend>Мебель <span class="count">{{ total }}</span></legend>
        <div class="presets">
          <button v-for="(p, i) in presets" :key="p.name" type="button" class="preset" :aria-pressed="preset === i"
                  @click="applyPreset(i)"><b>{{ p.name }}</b><small>{{ p.hint }}</small></button>
        </div>
        <details class="more">
          <summary>Изменить набор</summary>
          <ul class="catalog">
            <li v-for="c in CATALOG" :key="c.kind" :class="{ on: counts[c.kind] }">
              <span class="cname">{{ c.name }}</span>
              <span class="stepper">
                <button type="button" class="btn btn--small btn--quiet btn--icon" :aria-label="`Меньше: ${c.name}`" @click="bump(c.kind, -1); preset = -1">−</button>
                <output>{{ counts[c.kind] ?? 0 }}</output>
                <button type="button" class="btn btn--small btn--quiet btn--icon" :aria-label="`Больше: ${c.name}`" @click="bump(c.kind, 1); preset = -1">+</button>
              </span>
            </li>
          </ul>
        </details>
      </fieldset>

      <fieldset>
        <legend>Пожелания</legend>
        <div class="wishbox">
          <textarea v-model="wishText" aria-label="Пожелания" class="input" rows="2" placeholder="Например: стол у окна, кровать и шкаф в одной комнате" />
          <VoiceButton @text="t => (wishText = t)" />
        </div>
        <span class="lbl" role="status">{{ pending ? 'Проверяем пожелания…' : message }}</span>
      </fieldset>

      <div class="actions">
        <button class="btn btn--primary" :disabled="busy || !!pending || !total" @click="submit">Расставить мебель</button>
        <button v-if="!embedded" class="btn btn--quiet" :disabled="busy || !!pending || !total" @click="onlyFurniture">Контур придумает сервис</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.builder { display: grid; grid-template-columns: minmax(0, 1fr) minmax(320px, 420px); gap: 28px; align-items: start; }
.preview { position: sticky; top: 16px; aspect-ratio: 4 / 3; background: var(--board); border-radius: var(--r-l); padding: 12px; box-shadow: var(--shadow); }
.edit { position: absolute; left: 16px; top: 14px; }
.form { display: grid; gap: 18px; }
fieldset { border: 0; margin: 0; padding: 0; display: grid; gap: 10px; }
legend { font: 600 16px var(--font-display); margin-bottom: 8px; display: flex; gap: 10px; align-items: baseline; padding: 0; }
.count { font: 500 13px var(--font-ui); color: var(--ink-3); }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.row { display: flex; align-items: center; gap: 10px; }
.wrap { flex-wrap: wrap; }
.lbl { font-size: 13px; color: var(--ink-2); min-width: 86px; }
.win { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; }
.mini { width: 64px; min-height: 32px; padding: 2px 6px; }
.range { width: 100%; accent-color: var(--cobalt); }
.check { display: flex; gap: 8px; align-items: center; font-size: 14px; }
.presets { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.preset { display: grid; gap: 2px; text-align: left; padding: 10px 12px; border: 1.5px solid var(--line, #d9e2dc); border-radius: 12px; background: #fff; cursor: pointer; font: inherit; }
.preset small { color: #6b7d76; font-size: 12px; line-height: 1.3; }
.preset[aria-pressed='true'] { border-color: #1f6f63; background: #eef6f2; }
.more { margin-top: 10px; }
.more summary { cursor: pointer; color: #1f6f63; font-weight: 600; font-size: 14px; padding: 6px 0; }
.catalog { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
.catalog li { display: grid; grid-template-columns: 1fr auto; align-items: center; padding: 4px 4px 4px 10px; border-radius: var(--r-s); }
.catalog li.on { background: var(--board); }
.cname { font-size: 14px; display: flex; gap: 8px; align-items: baseline; }
.cname small { color: var(--ink-3); font-size: 12px; }
.stepper { display: inline-flex; align-items: center; gap: 2px; }
.stepper output { min-width: 18px; text-align: center; font-weight: 700; }
.opt { grid-column: 1 / -1; font-size: 12.5px; color: var(--ink-2); display: flex; gap: 6px; align-items: center; padding-bottom: 4px; }
.wishbox { display: flex; gap: 8px; align-items: start; }
.wishbox textarea { resize: vertical; }
.lbl:empty { display: none; }
.actions { display: flex; gap: 10px; flex-wrap: wrap; }
@media (max-width: 860px) {
  .builder { grid-template-columns: 1fr; }
  .preview { position: relative; top: 0; }
}
</style>
