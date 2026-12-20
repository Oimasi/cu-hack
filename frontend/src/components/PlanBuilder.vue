<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { CATALOG } from '../catalog'
import { parseCommands } from '../commands'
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
const wishText = ref('стол у окна, кровать и стол в разных комнатах')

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

const understood = computed(() => {
  if (!wishText.value.trim()) return { wishes: [] as Wish[], said: [] as string[], missed: [] as string[] }
  const p = parseCommands(wishText.value, draft.value)
  const wishes = p.actions.flatMap(a => (a.type === 'addWish' ? [a.wish] : []))
  return { wishes, said: p.said.filter(x => x.startsWith('Пожелание')), missed: p.missed }
})

function bump(kind: string, d: number) {
  const next = Math.max(0, Math.min(4, (counts[kind] ?? 0) + d))
  if (d > 0 && total.value >= 14) return
  counts[kind] = next
}

function submit() {
  emit('solve', { ...draft.value, wishes: understood.value.wishes.slice(0, 8) })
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
      <button class="btn btn--small edit" @click="emit('back')">Изменить план</button>
    </div>

    <div class="form">
      <fieldset>
        <legend>Мебель <span class="count">{{ total }} из 14</span></legend>
        <ul class="catalog">
          <li v-for="c in CATALOG" :key="c.kind" :class="{ on: counts[c.kind] }">
            <span class="cname">{{ c.name }}<small>{{ c.size[0] }}×{{ c.size[1] }}</small></span>
            <span class="stepper">
              <button type="button" class="btn btn--small btn--quiet btn--icon" :aria-label="`Меньше: ${c.name}`" @click="bump(c.kind, -1)">−</button>
              <output>{{ counts[c.kind] ?? 0 }}</output>
              <button type="button" class="btn btn--small btn--quiet btn--icon" :aria-label="`Больше: ${c.name}`" @click="bump(c.kind, 1)">+</button>
            </span>
            <label v-if="counts[c.kind]" class="opt"><input v-model="optional[c.kind]" type="checkbox" /> по желанию</label>
          </li>
        </ul>
      </fieldset>

      <fieldset>
        <legend>Пожелания</legend>
        <div class="wishbox">
          <textarea v-model="wishText" class="input" rows="2" placeholder="Например: стол у окна, кровать и шкаф в одной комнате" />
          <VoiceButton @text="t => (wishText = t)" />
        </div>
        <ul class="understood" aria-live="polite">
          <li v-for="w in understood.said" :key="w" class="chip chip--live">{{ w.replace('Пожелание: ', '') }}</li>
          <li v-for="m in understood.missed" :key="m" class="chip chip--bad">Не понял: «{{ m }}»</li>
        </ul>
      </fieldset>

      <div class="actions">
        <button class="btn btn--primary" :disabled="busy || !total" @click="submit">Расставить мебель</button>
        <button v-if="!embedded" class="btn btn--quiet" :disabled="busy || !total" @click="onlyFurniture">Контур придумает сервис</button>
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
.understood { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 6px; }
.actions { display: flex; gap: 10px; flex-wrap: wrap; }
@media (max-width: 860px) {
  .builder { grid-template-columns: 1fr; }
  .preview { position: relative; top: 0; }
}
</style>
