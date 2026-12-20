<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, useId, watch } from 'vue'
import { bbox, fmtLen, GRID, outlineEdges, snap, solidParts } from '../geometry'
import {
  draftRooms, edges, finishDraft, fixturesError, lengthOf, moveVertex, opening, outlineError,
  MAX_SIDE, MAX_WALLS, rectangle, reshape, segment, templateSize, type Draft,
} from '../drawer'
import PlanWizard from './builder/PlanWizard.vue'
import type { Apartment, Pt, Seg } from '../types'

const emit = defineEmits<{ done: [apt: Apartment] }>()
const tools = [
  ['wall', 'Перегородка', 'M3 5h18M3 19h18M10 5v5m0 5v4m0-4 5-4'],
  ['door', 'Дверь', 'M3 18h4V6a12 12 0 0 1 12 12h2'],
  ['window', 'Окно', 'M3 7h18v10H3zM12 7v10M3 12h18'],
  ['entry', 'Вход', 'M10 4h10v16H10M3 12h12m-4-4 4 4-4 4'],
  ['erase', 'Ластик', 'm3 14 11-11 7 7-10 10H9zM8 9l7 7m-5 4h11'],
] as const
type Tool = typeof tools[number][0] | 'corner'
const name = ref('Моя квартира')
const width = ref(600), depth = ref(450)
const free = ref(false)
const box = reactive<Draft>({ outline: rectangle(600, 450), closed: true, entry: null, windows: [], walls: [] })
const custom = reactive<Draft>({ outline: [], closed: false, entry: null, windows: [], walls: [] })
const draft = computed(() => free.value ? custom : box)
const pro = ref(false)
const step = ref(0)
const offer = ref(false)
const touring = ref(false)
const help = ref<HTMLButtonElement>()
const wizardDraft = computed({
  get: () => draft.value.closed ? draft.value : box,
  set: (next: Draft) => {
    const isBox = templateSize(next.outline)?.shape === 'rectangle'
    free.value = !isBox
    Object.assign(draft.value, next)
    if (isBox) {
      width.value = next.outline[1][0]
      depth.value = next.outline[2][1]
    }
    sizeError.value = ''
  },
})

function remember(key: string, value: string) {
  try { localStorage.setItem('metrazh.builder.' + key, value) } catch { /* Хранилище может быть отключено. */ }
}
onMounted(() => {
  try {
    pro.value = localStorage.getItem('metrazh.builder.mode') === 'pro'
    offer.value = !localStorage.getItem('metrazh.builder.intro')
  } catch { offer.value = true }
  remember('intro', 'seen')
})
function switchMode(value: boolean) {
  if (pro.value === value) return
  pro.value = value
  select(free.value ? 'corner' : 'entry')
  remember('mode', value ? 'pro' : 'simple')
  offer.value = false
}
function startTour() {
  offer.value = false
  touring.value = true
}
async function endTour() {
  touring.value = false
  await nextTick()
  help.value?.focus()
}
const tool = ref<Tool>('entry')
const bearing = ref(false), doorWidth = ref(90)
const error = ref(''), sizeError = ref('')
const origin = ref<Pt>(), cursor = ref<Pt>()
const svg = ref<SVGSVGElement>()
const pattern = useId()
const outer = computed(() => edges(draft.value.outline, draft.value.closed))
const rooms = computed(() => draft.value.closed ? draftRooms(draft.value).rooms : [])
const area = (v: number) => v.toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + ' м²'
const total = computed(() => area(rooms.value.reduce((sum, r) => sum + r.area, 0)))

function select(next: Tool) {
  tool.value = next
  origin.value = cursor.value = undefined
  error.value = ''
}

function mode(draw: boolean) {
  free.value = draw
  select(draw ? 'corner' : 'entry')
}

watch([width, depth], () => { if (pro.value || editing.value) resizeBox() })
function resizeBox() {
  const w = width.value, h = depth.value
  select(tool.value)
  if (![w, h].every(n => n >= 200 && n <= MAX_SIDE && n % GRID === 0)) {
    sizeError.value = `Ширина и глубина — от 200 до ${MAX_SIDE} см с шагом 10 см.`
    return
  }
  const next = reshape(box, rectangle(w, h))
  sizeError.value = fixturesError(next)
  if (sizeError.value) sizeError.value += ' Верните прежний размер или уберите элемент ластиком.'
  else Object.assign(box, next)
}

function undo() {
  if (origin.value) return select(tool.value)
  if (!free.value) return
  select('corner')
  if (custom.closed) custom.closed = false
  else custom.outline.pop()
}

const editing = ref(false)
function loadPlan({ source, origin, data }: MessageEvent) {
  if (source !== window.parent || origin !== location.origin || editing.value || data?.type !== 'redraw:init') return
  const { outline, entry, windows, walls } = data
  wizardDraft.value = { outline, entry, windows, walls, closed: true, imported: true }
  name.value = data.name
  editing.value = true
  touring.value = offer.value = false
  select(walls.length ? 'door' : 'entry')
}
function cancelEdit(e: KeyboardEvent) {
  if (editing.value && e.key === 'Escape') window.parent.postMessage({ type: 'redraw:cancel' }, location.origin)
}
onMounted(() => {
  if (window.parent === window) return
  window.addEventListener('message', loadPlan)
  window.addEventListener('keydown', cancelEdit)
  window.parent.postMessage({ type: 'redraw:ready' }, location.origin)
})
onUnmounted(() => {
  window.removeEventListener('message', loadPlan)
  window.removeEventListener('keydown', cancelEdit)
})

function done() {
  if (!free.value && sizeError.value) return
  if (origin.value) {
    error.value = 'Укажите конец отрезка или отмените первую точку.'
    return
  }
  const result = finishDraft(draft.value, name.value)
  if ('error' in result) error.value = result.error
  else if (editing.value) window.parent.postMessage({ type: 'redraw:done', apt: result.apt }, location.origin)
  else emit('done', result.apt)
}

const hint = computed(() => {
  switch (tool.value) {
    case 'corner':
      if (custom.closed) return 'Тяните за углы, чтобы изменить форму квартиры.'
      if (!custom.outline.length) return 'Нажмите на сетку, чтобы поставить первый угол.'
      return 'Отмечайте углы по очереди. Для замыкания нажмите на первую точку.'
    case 'entry': return 'Нажмите на наружную стену, чтобы поставить или перенести вход шириной 90 см.'
    case 'window': return origin.value ? 'Отметьте второй край окна на той же стене.' : 'Отметьте два края окна на наружной стене.'
    case 'wall': return origin.value ? 'Укажите конец перегородки.' : 'Соедините две стены. Дверь появится посередине.'
    case 'door': return 'Нажмите на перегородку, чтобы задать положение и ширину двери.'
    case 'erase': return 'Нажмите на перегородку, окно или вход, чтобы удалить.'
  }
})

// Координаты чертежа остаются в сантиметрах. Радиус касания и текст — в пикселях.
const frame = computed(() => {
  if (!free.value) return bbox(box.outline)
  // При правке углов сетка неподвижна. Для расстановки увеличиваем готовый контур.
  if (tool.value === 'corner' || !custom.closed) return { x: 0, y: 0, w: MAX_SIDE, h: MAX_SIDE }
  return bbox(custom.outline)
})
const pad = computed(() => Math.max(frame.value.w, frame.value.h) * 0.12)
const view = computed(() => {
  const { x, y, w, h } = frame.value, p = pad.value
  return [x - p, -y - h - p, w + 2 * p, h + 2 * p].join(' ')
})
const px = ref(1)
function measure() {
  const matrix = svg.value?.getScreenCTM()
  if (matrix?.a) px.value = 1 / matrix.a
}
watch(svg, (element, _, cleanup) => {
  if (!element) return
  const observer = new ResizeObserver(measure)
  observer.observe(element)
  cleanup(() => observer.disconnect())
})
watch(view, measure, { flush: 'post' })

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
const distance = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1])
function fromPointer(e: PointerEvent): Pt {
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.value!.getScreenCTM()!.inverse())
  return [snap(p.x), snap(-p.y)]
}

function nearest(p: Pt, lines: Seg[], radius = px.value * 14) {
  let hit: { point: Pt; line: Seg; index: number } | undefined
  lines.forEach((line, index) => {
    const [x, y, u, v] = line
    const point: Pt = [clamp(p[0], x, u), clamp(p[1], y, v)]
    const d = distance(p, point)
    if (d <= radius) {
      hit = { point, line, index }
      radius = d
    }
  })
  return hit
}

const anchor = computed(() => tool.value === 'corner' && !custom.closed ? custom.outline.at(-1) : origin.value)
function target(p: Pt): Pt {
  const start = anchor.value
  if (tool.value === 'door') return nearest(p, draft.value.walls.map(w => w.line))?.point ?? p
  if (tool.value === 'entry' || tool.value === 'window') return nearest(p, outer.value)?.point ?? p
  if (tool.value === 'erase') return p
  let [x, y] = p
  if (tool.value === 'wall') {
    const supports = [...outer.value, ...draft.value.walls.map(w => w.line)]
    const hit = nearest(p, supports)
    if (hit) [x, y] = hit.point
  } else {
    x = clamp(x, 0, MAX_SIDE)
    y = clamp(y, 0, MAX_SIDE)
    const first = custom.outline[0]
    if (first && custom.outline.length >= 3) {
      if (Math.abs(first[0] - x) <= px.value * 9) x = first[0]
      if (Math.abs(first[1] - y) <= px.value * 9) y = first[1]
    }
  }
  if (!start) return [x, y]
  return Math.abs(x - start[0]) > Math.abs(y - start[1]) ? [x, start[1]] : [start[0], y]
}

function mark(p: Pt, radius: number) {
  const d = draft.value
  error.value = ''
  if (tool.value === 'corner') {
    if (d.closed) return
    const close = d.outline.length > 0 && distance(p, d.outline[0]) <= radius
    const points = close ? d.outline : [...d.outline, target(p)]
    error.value = outlineError(points, close)
    if (!error.value) Object.assign(d, { outline: points, closed: close })
    return
  }
  if (tool.value === 'erase') {
    const items = [...d.windows, ...d.walls.map(w => w.line)]
    if (d.entry) items.push(d.entry)
    const hit = nearest(p, items)
    if (!hit) error.value = 'Нажмите ближе к удаляемому элементу.'
    else if (hit.index < d.windows.length) d.windows.splice(hit.index, 1)
    else if (hit.line === d.entry) d.entry = null
    else d.walls.splice(hit.index - d.windows.length, 1)
    if (hit && !free.value && sizeError.value) resizeBox()
    return
  }

  const next = { ...d }
  const hit = nearest(p, outer.value)
  if (tool.value === 'door') {
    const wall = nearest(p, d.walls.map(w => w.line))
    if (!wall) {
      error.value = 'Сначала нарисуйте перегородку, затем нажмите на неё.'
      return
    }
    next.walls = d.walls.map((w, i) => i === wall.index ? { ...w, door: opening(w.line, doorWidth.value, wall.point) } : w)
  } else if (tool.value === 'entry') {
    if (!hit || lengthOf(hit.line) < 90) {
      error.value = 'Выберите наружную стену длиной не менее 90 см.'
      return
    }
    next.entry = opening(hit.line, 90, hit.point)
  } else {
    if (tool.value === 'wall' && d.walls.length >= MAX_WALLS) {
      error.value = `Можно добавить не больше ${MAX_WALLS} перегородок.`
      return
    }
    if (tool.value === 'window' && !hit) {
      error.value = 'Поставьте край окна на наружную стену.'
      return
    }
    const point = target(p)
    if (!origin.value) {
      origin.value = point
      return
    }
    const line = segment(origin.value, point)
    if (tool.value === 'window') next.windows = [...d.windows, line]
    else next.walls = [...d.walls, { line, door: opening(line, doorWidth.value), load_bearing: bearing.value }]
  }
  error.value = fixturesError(next)
  if (!error.value) {
    Object.assign(d, next)
    origin.value = undefined
  }
}

let drag: { id: number; start: Pt; index: number; before: Draft; moved: boolean; drawing: boolean } | undefined
function down(e: PointerEvent) {
  if (!e.isPrimary || e.button !== 0) return
  svg.value!.setPointerCapture(e.pointerId)
  const start = fromPointer(e)
  const d = draft.value
  const handles = tool.value === 'corner' ? d.outline.map(([x, y]): Seg => [x, y, x, y]) : []
  const index = nearest(start, handles)?.index ?? -1
  const drawing = !origin.value && (tool.value === 'wall' || tool.value === 'window')
  drag = { id: e.pointerId, start, index, before: { ...d }, moved: false, drawing }
  cursor.value = start
}

function move(e: PointerEvent) {
  if (!e.isPrimary) return
  const p = fromPointer(e)
  cursor.value = p
  if (!drag || drag.id !== e.pointerId) return
  if (!drag.moved && distance(drag.start, p) > px.value * 4) {
    drag.moved = true
    if (drag.drawing) mark(drag.start, 0)
  }
  if (!drag.moved || drag.index < 0) return
  const { before, index } = drag
  const to: Pt = [clamp(p[0], 0, MAX_SIDE), clamp(p[1], 0, MAX_SIDE)]
  const points = moveVertex(before.outline, before.closed, index, to)
  const next = reshape(before, points)
  error.value = outlineError(points, before.closed) || (before.closed ? fixturesError(next) : '')
  if (!error.value) Object.assign(custom, next)
}

function up(e: PointerEvent) {
  if (!drag || drag.id !== e.pointerId) return
  const { moved, index, drawing, before } = drag
  drag = undefined
  cursor.value = undefined
  if (e.type === 'pointercancel') {
    if (drawing) origin.value = undefined
    Object.assign(draft.value, before)
    return
  }
  if (moved && (index >= 0 || (drawing && !origin.value))) return
  mark(fromPointer(e), px.value * 14)
}

function key(e: KeyboardEvent) {
  const steps: Record<string, Pt> = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }
  const step = steps[e.key]
  const bounds = frame.value
  const [x, y] = cursor.value ?? [bounds.x, bounds.y]
  if (step) {
    const k = e.shiftKey ? 100 : GRID
    cursor.value = [clamp(x + k * step[0], bounds.x, bounds.x + bounds.w), clamp(y + k * step[1], bounds.y, bounds.y + bounds.h)]
  } else if (e.key === 'Enter' || e.key === ' ') mark([x, y], 0)
  else if (e.key === 'Escape') select(tool.value)
  else if (e.key === 'Backspace') undo()
  else return
  e.preventDefault()
}

const points = computed(() => draft.value.outline.map(([x, y]) => `${x},${-y}`).join(' '))
const aim = computed(() => cursor.value && target(cursor.value))
const preview = computed(() => {
  if (!aim.value) return
  if (tool.value === 'entry') {
    const hit = nearest(aim.value, outer.value)
    if (hit && lengthOf(hit.line) >= 90) return opening(hit.line, 90, hit.point)
  }
  if (anchor.value && (anchor.value[0] === aim.value[0] || anchor.value[1] === aim.value[1]))
    return segment(anchor.value, aim.value)
})
const path = ([x, y, u, v]: Seg) => `M${x} ${-y}L${u} ${-v}`
const labeledRooms = computed(() => {
  const lines = [...outer.value, ...draft.value.walls.map(w => w.line)]
  return rooms.value.filter(({ label: [x, y] }) => !lines.some(([l, b, r, t]) =>
    x + 36 * px.value >= l && x - 36 * px.value <= r && y + 12 * px.value >= b && y - 12 * px.value <= t))
})
const dimensions = computed(() => {
  const normals = draft.value.closed ? outlineEdges(draft.value.outline) : []
  const gap = 36 * px.value
  const interior = draft.value.walls.map(w => w.line).filter(([x, y, u, v], i, lines) =>
    !lines.some(([l, b, r, t], j) => i !== j && (x === u) === (l === r) &&
      l <= u + gap && r >= x - gap && b <= v + gap && t >= y - gap))
  return [...outer.value, ...interior].map((line, i) => {
    const [x, y, u, v] = line
    const { nx, ny } = normals[i] ?? (x === u ? { nx: -1, ny: 0 } : { nx: 0, ny: 1 })
    const pos = i >= outer.value.length && lengthOf(line) > 100 * px.value ? 0.23 : 0.5
    const mx = x + (u - x) * pos + nx * 17 * px.value, my = -(y + (v - y) * pos) - ny * 17 * px.value
    return { transform: `translate(${mx} ${my}) rotate(${x === u ? -90 : 0})`, len: lengthOf(line) }
  })
})
</script>

<template>
  <section class="drawer" :class="{ editing, offering: offer }" aria-label="Конструктор квартиры">
    <div v-if="!editing" class="toolbar">
      <div class="seg" role="group" aria-label="Режим конструктора">
        <button :aria-pressed="!pro" @click="switchMode(false)">Обычный</button>
        <button :aria-pressed="pro" @click="switchMode(true)">Для профи</button>
      </div>
      <button ref="help" class="btn btn--quiet help" @click="startTour">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
          <circle cx="12" cy="12" r="10"/><path d="M9 9a3 3 0 1 1 4.5 2.6Q12 12.4 12 14m0 2v2"/>
        </svg>
        Как это работает
      </button>
      <div v-if="offer" class="offer" role="status">
        Показать, как работает?
        <button class="btn btn--small btn--primary" @click="startTour">Да</button>
        <button class="btn btn--small btn--quiet" aria-label="Закрыть подсказку" @click="offer = false">×</button>
      </div>
    </div>
    <PlanWizard v-if="!editing && (!pro || touring)" v-model="wizardDraft" v-model:step="step" @click="offer = false"
                :name="name" :touring="touring" @end-tour="endTour" @done="emit('done', $event)" />
    <div v-else class="layout">
      <div class="settings">
        <div v-if="!editing" class="seg" role="group" aria-label="Форма квартиры">
          <button type="button" :aria-pressed="!free" @click="mode(false)">Прямоугольник</button>
          <button type="button" :aria-pressed="free" @click="mode(true)">Свободный контур</button>
        </div>
        <label class="field">Название
          <input v-model="name" class="input" maxlength="60" @input="error = ''" />
        </label>
        <div v-if="!free" class="pair">
          <label class="field">Ширина, см
            <input v-model.number="width" class="input" type="number" min="200" :max="MAX_SIDE" step="10" inputmode="numeric" />
          </label>
          <label class="field">Глубина, см
            <input v-model.number="depth" class="input" type="number" min="200" :max="MAX_SIDE" step="10" inputmode="numeric" />
          </label>
        </div>
        <div v-else class="pair">
          <button type="button" class="btn" :aria-pressed="tool === 'corner'" @click="select('corner')">Углы</button>
          <button type="button" class="btn" :disabled="!custom.outline.length && !origin" @click="undo">
            {{ origin ? 'Отменить точку' : custom.closed ? 'Разомкнуть' : 'Отменить точку' }}
          </button>
        </div>
        <div class="pair tools" role="group" aria-label="Инструменты">
          <button v-for="[id, title, icon] in tools" :key="id" type="button" class="btn"
                  :aria-pressed="tool === id" :disabled="!draft.closed" @click="select(id)">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                 stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path :d="icon" />
            </svg>
            {{ title }}
          </button>
        </div>
        <div v-if="tool === 'wall' || tool === 'door'" class="pair">
          <label class="field">Дверь, см
            <select v-model.number="doorWidth" class="input">
              <option v-for="n in [80, 90, 100, 110, 120]" :key="n">{{ n }}</option>
            </select>
          </label>
          <label v-if="tool === 'wall'" class="bearing"><input v-model="bearing" type="checkbox" /> Несущая стена</label>
        </div>
      </div>

      <div class="sheet">
        <div class="summary">
          <button v-if="origin && !free" type="button" class="btn btn--small" @click="undo">Отменить точку</button>
          <span v-else class="chip">Сетка 10 см</span>
          <span v-if="preview && lengthOf(preview) > 0" class="chip chip--live">{{ fmtLen(lengthOf(preview)) }} м</span>
          <strong v-if="draft.closed">{{ total }}</strong>
          <strong v-else>Углов {{ custom.outline.length }}</strong>
        </div>
        <svg ref="svg" class="drawing" :viewBox="view" tabindex="0" role="application"
             aria-label="План квартиры. Стрелки перемещают курсор, Enter ставит точку, Backspace отменяет."
             @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up"
             @pointerleave="cursor = undefined" @keydown="key">
          <defs>
            <pattern :id="pattern" width="100" height="100" patternUnits="userSpaceOnUse">
              <path v-for="i in 10" :key="i" :d="`M${i * 10 - 10} 0v100M0 ${i * 10 - 10}h100`"
                    stroke="var(--ink)" :opacity="i === 1 ? 0.36 : 0.09" vector-effect="non-scaling-stroke" />
            </pattern>
          </defs>
          <rect :x="frame.x" :y="-frame.y - frame.h" :width="frame.w" :height="frame.h" :fill="`url(#${pattern})`"
                stroke="var(--ink)" stroke-opacity=".18" :stroke-width="px" />
          <polygon v-if="draft.closed" :points="points" fill="var(--cobalt)" fill-opacity=".035"
                   stroke="var(--ink)" stroke-width="6" vector-effect="non-scaling-stroke" />
          <polyline v-else :points="points" stroke="var(--ink)" stroke-width="4" fill="none" vector-effect="non-scaling-stroke" />
          <g v-for="(wall, i) in draft.walls" :key="i">
            <path v-for="part in solidParts(wall.line, wall.door)" :key="path(part)" :d="path(part)"
                  stroke="var(--ink)" :stroke-width="wall.load_bearing ? 7 : 4" vector-effect="non-scaling-stroke" />
            <path v-if="wall.door" :d="path(wall.door)" stroke="var(--cobalt)" stroke-dasharray="3 3"
                  stroke-width="2" vector-effect="non-scaling-stroke" />
          </g>
          <g v-for="win in draft.windows" :key="path(win)">
            <path :d="path(win)" stroke="var(--cobalt)" stroke-width="7" vector-effect="non-scaling-stroke" />
            <path :d="path(win)" stroke="var(--board)" stroke-width="3" vector-effect="non-scaling-stroke" />
          </g>
          <g v-if="draft.entry">
            <path :d="path(draft.entry)" stroke="var(--board)" stroke-width="8" vector-effect="non-scaling-stroke" />
            <path :d="path(draft.entry)" stroke="var(--cobalt)" stroke-width="2" stroke-dasharray="4 3" vector-effect="non-scaling-stroke" />
            <text :x="(draft.entry[0] + draft.entry[2]) / 2" :y="-(draft.entry[1] + draft.entry[3]) / 2"
                  :font-size="12 * px" :stroke-width="5 * px" fill="var(--cobalt)">Вход</text>
          </g>
          <text v-for="({ len, transform }, i) in dimensions" :key="i" :transform="transform"
                :font-size="12 * px" :stroke-width="5 * px" fill="var(--ink)">{{ fmtLen(len) }} м</text>
          <text v-for="room in labeledRooms" :key="room.id" class="room" :x="room.label[0]" :y="-room.label[1]"
                :font-size="14 * px" :stroke-width="6 * px" fill="var(--ink)">{{ area(room.area) }}</text>
          <g v-if="tool === 'corner'">
            <circle v-for="([x, y], i) in custom.outline" :key="i" :cx="x" :cy="-y" :r="px * (i ? 5 : 7)"
                    :fill="i ? 'var(--board)' : 'var(--cobalt)'" stroke="var(--cobalt)" :stroke-width="2 * px" />
          </g>
          <path v-if="preview" :d="path(preview)" stroke="var(--cobalt)" stroke-width="3" stroke-dasharray="6 3"
                vector-effect="non-scaling-stroke" />
          <circle v-if="origin" :cx="origin[0]" :cy="-origin[1]" :r="5 * px" fill="var(--cobalt)" />
          <circle v-if="aim" :cx="aim[0]" :cy="-aim[1]" :r="5 * px" fill="none"
                  :stroke="tool === 'erase' ? 'var(--signal)' : 'var(--cobalt)'" :stroke-width="2 * px" />
        </svg>
      </div>

      <div class="actions">
        <p aria-live="polite" :class="{ error: error || (!free && sizeError) }">{{ (!free && sizeError) || error || hint }}</p>
        <button type="button" class="btn btn--primary" @click="done">{{ editing ? 'Готово — пересчитать' : 'Готово — к мебели' }}</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.drawer.editing { position: fixed; inset: 0; z-index: 100; overflow: auto; padding: 16px; background: var(--board); }
.drawer { container-type: inline-size; min-width: 0; font-family: var(--font-ui); color: var(--ink); }
.toolbar { display: flex; align-items: center; justify-content: space-between; gap: 5px; margin-bottom: 10px; position: relative; }
#app .drawer :deep(button), #app .drawer :deep(.input) { min-height: 44px; }
.toolbar .seg button { flex: auto; padding-inline: 15px; white-space: nowrap; }
.offer { display: flex; align-items: center; gap: 6px; font-size: 14px; font-weight: 500; background: var(--board);
  padding: 4px 4px 4px 16px; border-radius: var(--r-l); box-shadow: var(--shadow); position: absolute; left: 50%; transform: translateX(-50%); white-space: nowrap; }
.offer button { min-width: 44px; }
.offer .btn--quiet { font-size: 22px; }
@container (max-width: 800px) {
  .toolbar { flex-wrap: wrap; }
  .offering :deep(.wizard) { --offer-height: 57px; }
  .toolbar .seg button { padding-inline: 8px; font-size: 13px; }
  .help { padding: 0 3px; font-size: 13px; }
  .offer { position: static; transform: none; flex: 1 0 100%; justify-content: center; }
}
@container (max-width: 350px) {
  .help svg { display: none; }
}
.layout { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 18px 26px; align-items: start; }
.settings, .actions { display: grid; gap: 14px; }
.settings { grid-area: 1 / 2; }
.actions { grid-area: 2 / 2; }
.seg button { flex: 1; min-height: 38px; padding-inline: 3px; white-space: normal; }
.pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.pair .btn { min-height: 44px; font-size: 14px; padding: 0 5px; }
.tools .btn { justify-content: flex-start; padding-left: 10px; }
.tools .btn:first-child { grid-column: span 2; justify-content: center; }
.standalone .layout { min-height: calc(100dvh - 132px); grid-template-rows: auto 1fr; }
.standalone .drawing { flex: 1 1 0px; height: 0; min-height: 320px; }
.standalone .actions { align-self: stretch; align-content: space-between; }
.btn[aria-pressed="true"] { background: var(--cobalt); border-color: var(--cobalt); color: var(--board); }
.bearing { display: flex; align-items: center; gap: 5px; align-self: end; min-height: 40px; }
.bearing input { width: 19px; height: 19px; accent-color: var(--cobalt); }
.actions p { margin: 0; min-height: 3em; font-size: 14px; }
.error { color: var(--signal); font-weight: 600; }
.sheet { grid-area: 1 / 1 / 3 / 2; align-self: stretch; display: flex; flex-direction: column; background: var(--board); border-radius: 16px; }
.summary { display: flex; align-items: center; gap: 6px; padding: 12px 14px 0; min-height: 46px; }
.summary strong { margin-left: auto; font: 500 14px var(--font-display); }
.drawing { width: 100%; height: clamp(370px, 56cqw, 65svh); margin: auto; cursor: crosshair; touch-action: none; user-select: none; }
.drawing text { text-anchor: middle; dominant-baseline: central; font-weight: 600; stroke: var(--board); paint-order: stroke; stroke-linejoin: round; }
.drawing .room { font-family: var(--font-display); font-weight: 500; }
.input:focus-visible, .drawing:focus-visible { outline: 2px solid var(--cobalt); outline-offset: 2px; }
@container (max-width: 740px) {
  .standalone .layout { gap: 8px; }
  .standalone .sheet { flex: 1; }
  .standalone .drawing { min-height: clamp(184px, 25dvh, 230px); }
  .standalone .settings { gap: 7px; }
  .standalone .settings > .field { display: flex; align-items: center; gap: 12px; }
  .standalone .summary { min-height: 36px; padding-top: 4px; }
  .standalone .tools { grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 6px; }
  .standalone .tools .btn { grid-column: span 2; justify-content: center; padding: 0; gap: 4px; }
  .standalone .tools .btn:nth-child(-n+2) { grid-column: span 3; }
  .layout { display: flex; flex-direction: column; align-items: stretch; gap: 12px; }
  .settings, .actions { gap: 10px; }
  .drawing { height: min(100cqw, 58svh); }
  .summary { padding: 10px 10px 0; }
  .actions p { min-height: 0; }
  .input { font-size: 16px; }
}
@container (max-width: 320px) {
  .tools .btn { padding: 0 3px; font-size: 13px; justify-content: center; }
  .tools svg { width: 16px; }
  .summary strong { font-size: 12px; }
}
</style>
