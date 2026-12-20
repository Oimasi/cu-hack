<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { CATALOG } from '../catalog'
import { parseCommands } from '../commands'
import type { Apartment, Furniture, Seg, Wall, Wish } from '../types'
import PlanSvg from './PlanSvg.vue'
import VoiceButton from './VoiceButton.vue'

type Side = 'bottom' | 'top' | 'left' | 'right'
const emit = defineEmits<{ solve: [apt: Apartment]; generate: [items: { name: string; size: [number, number]; count: number; required: boolean }[]] }>()
defineProps<{ busy?: boolean }>()

const s = reactive({
  name: 'Моя квартира',
  w: 620, h: 460,
  entrySide: 'bottom' as Side, entryPos: 0.45,
  windows: { top: 2, bottom: 0, left: 0, right: 1 } as Record<Side, number>,
  partition: 'none' as 'none' | 'vertical' | 'horizontal',
  partPos: 0.45, doorPos: 0.3, bearing: false,
})

const counts = reactive<Record<string, number>>({ bed: 1, desk: 1, wardrobe: 1, armchair: 1 })
const optional = reactive<Record<string, boolean>>({ armchair: true })
const wishText = ref('стол у окна, кровать и стол в разных комнатах')

const r10 = (v: number) => Math.round(v / 10) * 10
const sideLen = (side: Side) => (side === 'top' || side === 'bottom' ? s.w : s.h)

function seg(side: Side, a: number, b: number): Seg {
  if (side === 'bottom') return [a, 0, b, 0]
  if (side === 'top') return [a, s.h, b, s.h]
  if (side === 'left') return [0, a, 0, b]
  return [s.w, a, s.w, b]
}

const entry = computed<[number, number]>(() => {
  const L = sideLen(s.entrySide)
  const a = Math.min(L - 100, Math.max(10, r10(s.entryPos * (L - 90))))
  return [a, a + 90]
})

const windows = computed<Seg[]>(() => {
  const out: Seg[] = []
  for (const side of ['top', 'bottom', 'left', 'right'] as Side[]) {
    const n = s.windows[side]
    if (!n) continue
    const L = sideLen(side)
    const ww = Math.min(140, r10(L / (n + 1) - 20))
    if (ww < 60) continue
    for (let i = 0; i < n; i++) {
      let a = r10((L * (i + 1)) / (n + 1) - ww / 2)
      a = Math.max(10, Math.min(L - ww - 10, a))
      // не касаться входа
      if (side === s.entrySide && a < entry.value[1] + 10 && a + ww > entry.value[0] - 10) continue
      out.push(seg(side, a, a + ww))
    }
  }
  return out
})

const walls = computed<Wall[]>(() => {
  if (s.partition === 'none') return []
  const vertical = s.partition === 'vertical'
  const L = vertical ? s.h : s.w
  const at = r10((vertical ? s.w : s.h) * s.partPos)
  const d0 = Math.max(10, Math.min(L - 100, r10(s.doorPos * (L - 90))))
  const line: Seg = vertical ? [at, 0, at, s.h] : [0, at, s.w, at]
  const door: Seg = vertical ? [at, d0, at, d0 + 90] : [d0, at, d0 + 90, at]
  return [{ id: 'w1', line, door, load_bearing: s.bearing }]
})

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

const draft = computed<Apartment>(() => ({
  id: 'MY', name: s.name || 'Моя квартира',
  outline: [[0, 0], [s.w, 0], [s.w, s.h], [0, s.h]],
  entry: seg(s.entrySide, ...entry.value),
  windows: windows.value, walls: walls.value, furniture: furniture.value, wishes: [],
}))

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
const SIDES: [Side, string][] = [['top', 'Сверху'], ['bottom', 'Снизу'], ['left', 'Слева'], ['right', 'Справа']]
</script>

<template>
  <div class="builder">
    <div class="preview" aria-hidden="false">
      <PlanSvg :apt="draft" :plan="null" variant="base" :editable="false" />
      <p class="dims">{{ (s.w / 100).toLocaleString('ru-RU') }} × {{ (s.h / 100).toLocaleString('ru-RU') }} м</p>
    </div>

    <div class="form">
      <fieldset>
        <legend>Стены</legend>
        <label class="field">Название
          <input v-model="s.name" class="input" maxlength="60" />
        </label>
        <div class="two">
          <label class="field">Ширина, см
            <input v-model.number="s.w" class="input" type="number" min="300" max="1000" step="10" @change="s.w = Math.max(300, Math.min(1000, r10(s.w)))" />
          </label>
          <label class="field">Глубина, см
            <input v-model.number="s.h" class="input" type="number" min="300" max="1000" step="10" @change="s.h = Math.max(300, Math.min(1000, r10(s.h)))" />
          </label>
        </div>
        <div class="row">
          <span class="lbl">Вход</span>
          <div class="seg" role="group" aria-label="Стена входа">
            <button v-for="[k, t] in SIDES" :key="k" type="button" :aria-pressed="s.entrySide === k" @click="s.entrySide = k">{{ t }}</button>
          </div>
        </div>
        <input v-model.number="s.entryPos" type="range" min="0" max="1" step="0.01" aria-label="Положение входа" class="range" />
        <div class="row wrap">
          <span class="lbl">Окна</span>
          <label v-for="[k, t] in SIDES" :key="k" class="win">
            {{ t }}
            <select v-model.number="s.windows[k]" class="input mini">
              <option :value="0">нет</option><option :value="1">1</option><option :value="2">2</option><option :value="3">3</option>
            </select>
          </label>
        </div>
        <div class="row wrap">
          <span class="lbl">Перегородка</span>
          <div class="seg" role="group" aria-label="Перегородка">
            <button type="button" :aria-pressed="s.partition === 'none'" @click="s.partition = 'none'">Нет</button>
            <button type="button" :aria-pressed="s.partition === 'vertical'" @click="s.partition = 'vertical'">Поперёк</button>
            <button type="button" :aria-pressed="s.partition === 'horizontal'" @click="s.partition = 'horizontal'">Вдоль</button>
          </div>
        </div>
        <template v-if="s.partition !== 'none'">
          <label class="field">Где стоит
            <input v-model.number="s.partPos" type="range" min="0.2" max="0.8" step="0.01" class="range" />
          </label>
          <label class="field">Где проём
            <input v-model.number="s.doorPos" type="range" min="0" max="1" step="0.01" class="range" />
          </label>
          <label class="check"><input v-model="s.bearing" type="checkbox" /> Несущая, сносить нельзя</label>
        </template>
      </fieldset>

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
        <button class="btn btn--quiet" :disabled="busy || !total" @click="onlyFurniture">Контур придумает сервис</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.builder { display: grid; grid-template-columns: minmax(0, 1fr) minmax(320px, 420px); gap: 28px; align-items: start; }
.preview { position: sticky; top: 16px; aspect-ratio: 4 / 3; background: var(--board); border-radius: var(--r-l); padding: 12px; box-shadow: var(--shadow); }
.dims { position: absolute; left: 20px; top: 14px; margin: 0; font: 600 14px var(--font-display); color: var(--ink-2); }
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
