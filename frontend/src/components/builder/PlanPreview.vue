<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useId } from 'vue'
import { bbox, solidParts, type Room } from '../../geometry'
import { edges, wallPositions, type Draft, type Fixture } from '../../drawer'
import type { Pt, Seg } from '../../types'

const props = defineProps<{
  draft: Draft
  rooms: Room[]
  step: number
  selected: number
  fixture: Fixture
  movable: boolean
}>()
const emit = defineEmits<{
  select: [index: number]
  move: [index: number, coordinate: number]
  place: [line: Seg, point: Pt]
}>()
const svg = ref<SVGSVGElement>()
const floor = useId()
const width = ref(320), height = ref(260)
const observer = new ResizeObserver(([entry]) => {
  width.value = entry.contentRect.width
  height.value = entry.contentRect.height
})
onMounted(() => observer.observe(svg.value!))
onUnmounted(() => observer.disconnect())
const box = computed(() => bbox(props.draft.outline))
const outer = computed(() => edges(props.draft.outline))
const scale = computed(() => Math.max(.01, Math.min((width.value - 86) / box.value.w, (height.value - 86) / box.value.h)))
const posX = (x: number) => width.value / 2 + (x - box.value.x - box.value.w / 2) * scale.value + 8
const posY = (y: number) => height.value / 2 - (y - box.value.y - box.value.h / 2) * scale.value + 8
const path = ([x, y, u, v]: Seg) => `M${posX(x)} ${posY(y)} L${posX(u)} ${posY(v)}`
const points = computed(() => props.draft.outline.map(([x, y]) => [posX(x), posY(y)].join(',')).join(' '))
const center = ([x, y, u, v]: Seg) => `translate(${posX((x + u) / 2)} ${posY((y + v) / 2)})`
const meters = (n: number) => (n / 100).toLocaleString('ru-RU') + ' м'
const dimensions = computed(() => {
  const { x, y, w, h } = box.value
  return [
    { transform: `translate(${posX(x + w / 2)} ${posY(y + h) - 24})`, value: w },
    { transform: `translate(${posX(x) - 24} ${posY(y + h / 2)}) rotate(-90)`, value: h },
  ]
})

let drag: { id: number; index: number; offset: number; vertical: boolean } | undefined
function down(e: PointerEvent, index: number) {
  if (e.button || !e.isPrimary) return
  emit('select', index)
  if (!props.movable) return
  const { line } = props.draft.walls[index]
  const vertical = line[0] === line[2]
  const value = wallPositions(props.draft.walls)[index]
  drag = { id: e.pointerId, index, vertical, offset: value - (vertical ? e.clientX : -e.clientY) / scale.value }
  const target = e.currentTarget as SVGElement
  target.setPointerCapture(e.pointerId)
}
function move(e: PointerEvent) {
  if (!drag || drag.id !== e.pointerId) return
  emit('move', drag.index, drag.offset + (drag.vertical ? e.clientX : -e.clientY) / scale.value)
}
function adjust(e: KeyboardEvent, index: number) {
  const delta = { ArrowLeft: -10, ArrowRight: 10, ArrowDown: -10, ArrowUp: 10 }[e.key]
  if (!delta || !props.movable) return
  e.preventDefault()
  emit('move', index, wallPositions(props.draft.walls)[index] + delta)
}

const cursor = ref<Pt>()
function aim(e: KeyboardEvent, line: Seg) {
  const delta = { ArrowLeft: -10, ArrowRight: 10, ArrowDown: -10, ArrowUp: 10 }[e.key]
  if (!delta) return
  e.preventDefault()
  const axis = line[0] === line[2] ? 1 : 0
  const point: Pt = cursor.value ?? [(line[0] + line[2]) / 2, (line[1] + line[3]) / 2]
  point[axis] = Math.max(line[axis], Math.min(line[axis + 2], point[axis] + delta))
  cursor.value = point
}
function place(line: Seg, e?: MouseEvent) {
  const [x, y, u, v] = line
  const point: Pt = [(x + u) / 2, (y + v) / 2]
  if (e && e.detail) {
    const rect = svg.value!.getBoundingClientRect()
    if (x === u) point[1] = y + (posY(y) - (e.clientY - rect.top)) / scale.value
    else point[0] = x + (e.clientX - rect.left - posX(x)) / scale.value
  }
  emit('place', line, e?.detail ? point : cursor.value ?? point)
}
</script>

<template>
  <div class="canvas">
    <svg ref="svg" class="plan" role="group" aria-label="План квартиры">
      <defs>
        <pattern :id="floor" width="108" height="36" patternUnits="userSpaceOnUse">
          <path d="M0 0h108M0 18h108M25 0v18m54 0v18" fill="none" stroke="var(--wood)" stroke-opacity=".26" />
        </pattern>
      </defs>
      <polygon :points="points" fill="var(--wood)" fill-opacity=".16" />
      <polygon :points="points" :fill="`url(#${floor})`" stroke="var(--ink)" stroke-width="7" stroke-linejoin="round" />
      <g v-for="{ transform, value } in dimensions" :key="transform" :transform="transform">
        <path :d="`M${-value * scale / 2} -5v10m0 -5h${value * scale}m0 -5v10`" stroke="var(--ink-3)" fill="none"/>
        <text class="measure">{{ meters(value) }}</text>
      </g>
      <g v-for="({ line, door, load_bearing }, i) in draft.walls" :key="i"
         :stroke="step === 1 && i === selected ? 'var(--cobalt)' : 'var(--ink)'">
        <path v-for="part in solidParts(line, door)" :key="path(part)" :d="path(part)" :stroke-width="load_bearing ? 8 : 4"/>
        <path v-if="door" :d="path(door)" stroke-width="1.5" stroke-dasharray="4 4"/>
      </g>
      <g v-for="win in draft.windows" :key="path(win)">
        <path :d="path(win)" stroke="var(--cobalt)" stroke-width="9"/>
        <path :d="path(win)" stroke="var(--board)" stroke-width="4"/>
      </g>
      <g v-if="draft.entry">
        <path :d="path(draft.entry)" stroke="var(--board)" stroke-width="10"/>
        <path :d="path(draft.entry)" stroke="var(--ok)" stroke-dasharray="4 3" stroke-width="2"/>
        <text :transform="center(draft.entry)" class="entrance">Вход</text>
      </g>
      <text v-for="room in rooms" :key="room.id" class="area" :x="posX(room.label[0])" :y="posY(room.label[1])">
        {{ room.area.toLocaleString('ru-RU') }} м²
      </text>
      <g v-if="step === 1">
        <g v-for="({ line }, i) in draft.walls" :key="i" :class="{ active: selected === i }">
          <g v-if="movable" :transform="center(line) + (line[0] === line[2] ? '' : ' rotate(90)')">
            <circle r="14" stroke-width="1.5"/>
            <path d="M-3 -4l-4 4 4 4M3 -4l4 4-4 4" fill="none" stroke-width="2" stroke-linecap="round"/>
          </g>
          <path :d="path(line)" class="target wall" role="button" tabindex="0" :aria-label="`Перегородка ${i + 1}`"
                :aria-pressed="i === selected" :style="{ cursor: movable ? (line[0] === line[2] ? 'ew-resize' : 'ns-resize') : 'pointer' }"
                @focus="emit('select', i)" @keydown="adjust($event, i)" @keydown.enter.space.prevent="emit('select', i)"
                @pointerdown="down($event, i)" @pointermove="move" @lostpointercapture="drag = undefined"/>
        </g>
      </g>
      <g v-if="step === 2">
        <path v-for="(line, i) in outer" :key="i" :d="path(line)" class="target" role="button" tabindex="0"
              :aria-label="`Стена ${i + 1}, ${fixture === 'window' ? 'окно' : 'вход'}`"
              @click="place(line, $event)" @blur="cursor = undefined" @keydown="aim($event, line)"
              @keydown.enter.space.prevent="place(line)" />
        <circle v-if="cursor" :cx="posX(cursor[0])" :cy="posY(cursor[1])" r="6" pointer-events="none" />
      </g>
    </svg>
  </div>
</template>

<style scoped>
.canvas { position: relative; min-height: 220px; min-width: 0; border-radius: var(--r-l); background: var(--board); }
.plan { position: absolute; inset: 0; width: 100%; height: 100%; user-select: none; }
text { fill: var(--ink); font-weight: 600; text-anchor: middle; dominant-baseline: central; pointer-events: none; }
.measure, .entrance { font-size: 14px; paint-order: stroke; stroke: var(--board); stroke-width: 7px; stroke-linejoin: round; }
.entrance { fill: var(--ok); }
.area { font: 500 clamp(12px, 1.6cqw, 18px) var(--font-display); }
.target { fill: none; stroke: transparent; stroke-width: 44; cursor: pointer; }
.target:focus-visible { outline: none; stroke: var(--cobalt); stroke-opacity: .18; }
@media (hover: hover) {
  .target:hover { stroke: var(--cobalt); stroke-opacity: .1; }
}
.wall { touch-action: none; }
circle { fill: var(--board); stroke: var(--ink); }
circle + path { stroke: var(--ink); }
.active circle { fill: var(--cobalt); stroke: var(--cobalt); }
.active circle + path { stroke: var(--board); }
</style>
