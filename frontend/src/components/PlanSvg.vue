<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  bbox, computeRooms, fmtArea, fmtLen, footprint, outlineEdges, planViewBox, rotated, snap, solidParts, wallsFor, type Box,
} from '../geometry'
import type { Apartment, Placed, Plan, Variant } from '../types'

const ROOM_TINTS = ['#ead9bd', '#dfe4dd', '#e8dccb', '#dbe1e6', '#efe3cf', '#e3ddd6', '#e6e9d8', '#eadad2']

const props = withDefaults(defineProps<{
  apt: Apartment
  plan: Plan | null
  variant: Variant
  highlights?: string[]
  selected?: string
  editable?: boolean
  compact?: boolean
  colors?: Record<string, string>
  viewBox?: Box
}>(), { highlights: () => [], selected: '', editable: true, compact: false })

const emit = defineEmits<{ move: [p: Placed]; select: [id: string] }>()

const box = computed(() => bbox(props.apt.outline))
const vb = computed(() => {
  const { x, y, w, h } = props.viewBox ?? planViewBox(box.value, props.compact ? 20 : 90)
  return `${x} ${y} ${w} ${h}`
})
// SVG рисуем в системе с Y вниз: y_svg = -y
const pts = computed(() => props.apt.outline.map(([x, y]) => `${x},${-y}`).join(' '))
const walls = computed(() => wallsFor(props.apt, props.variant, props.plan))
const rooms = computed(() => computeRooms(props.apt, walls.value))
const edges = computed(() => outlineEdges(props.apt.outline))
const hl = computed(() => new Set(props.highlights))
// подписи в сантиметрах плана: масштабируем по размеру квартиры, чтобы читались одинаково
const k = computed(() => Math.max(box.value.w, box.value.h) / 640)

const roomPaths = computed(() => rooms.value.rooms.map(r => {
  const { cols, box: b } = rooms.value
  // объединяем клетки по строкам в полосы, чтобы не рисовать тысячи прямоугольников
  const rows = new Map<number, number[]>()
  for (const c of r.cellList) {
    const i = c % cols, j = (c - i) / cols
    if (!rows.has(j)) rows.set(j, [])
    rows.get(j)!.push(i)
  }
  let d = ''
  for (const [j, is] of rows) {
    is.sort((a, b) => a - b)
    let s = is[0], prev = is[0]
    for (let k = 1; k <= is.length; k++) {
      if (k < is.length && is[k] === prev + 1) { prev = is[k]; continue }
      const x = b.x + s * 10, y = -(b.y + (j + 1) * 10)
      d += `M${x} ${y}h${(prev - s + 1) * 10}v10h${-(prev - s + 1) * 10}z`
      if (k < is.length) { s = is[k]; prev = is[k] }
    }
  }
  return { id: r.id, d, area: r.area, label: r.label, color: ROOM_TINTS[r.id % ROOM_TINTS.length] }
}))

const items = computed(() => {
  if (!props.plan) return []
  return props.plan.items.flatMap(p => {
    const f = props.apt.furniture.find(x => x.id === p.id)
    if (!f) return []
    const fp = footprint(f, p)
    return [{ p, f, fp }]
  })
})

const dims = computed(() => edges.value.map(e => {
  const off = props.compact ? 0 : 40
  const ax = e.a[0] + e.nx * off, ay = e.a[1] + e.ny * off
  const bx = e.b[0] + e.nx * off, by = e.b[1] + e.ny * off
  const mx = (ax + bx) / 2 + e.nx * 14, my = (ay + by) / 2 + e.ny * 14
  const vertical = Math.abs(e.a[0] - e.b[0]) < 1
  return { ax, ay, bx, by, mx, my, vertical, len: e.len, nx: e.nx, ny: e.ny }
}))

function shortName(name: string, w: number) {
  const max = Math.max(3, Math.floor(w / (7.6 * k.value)))
  return name.length > max ? name.slice(0, max - 1) + '…' : name
}

// ---------- перетаскивание ----------
const svg = ref<SVGSVGElement>()
let drag: { id: string; ox: number; oy: number; start: Placed; moved: boolean } | null = null

function toPlan(e: PointerEvent) {
  const pt = svg.value!.createSVGPoint()
  pt.x = e.clientX; pt.y = e.clientY
  const p = pt.matrixTransform(svg.value!.getScreenCTM()!.inverse())
  return { x: p.x, y: -p.y }
}

function down(e: PointerEvent, p: Placed) {
  emit('select', p.id)
  if (!props.editable) return
  const q = toPlan(e)
  drag = { id: p.id, ox: q.x - p.x, oy: q.y - p.y, start: { ...p }, moved: false }
  ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
}
function move(e: PointerEvent) {
  if (!drag) return
  const q = toPlan(e)
  const x = snap(q.x - drag.ox), y = snap(q.y - drag.oy)
  const cur = props.plan?.items.find(i => i.id === drag!.id)
  if (cur && (cur.x !== x || cur.y !== y)) {
    drag.moved = true
    emit('move', { ...cur, x, y })
  }
}
function up() { drag = null }

function key(e: KeyboardEvent, p: Placed) {
  if (!props.editable) return
  const f = props.apt.furniture.find(x => x.id === p.id)
  if (!f) return
  const step: Record<string, [number, number]> = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] }
  if (step[e.key]) {
    e.preventDefault()
    const k = e.shiftKey ? 5 : 1
    emit('move', { ...p, x: p.x + step[e.key][0] * k, y: p.y + step[e.key][1] * k })
  } else if (e.key === 'r' || e.key === 'R' || e.key === 'к' || e.key === 'К') {
    e.preventDefault()
    emit('move', rotated(f, p))
  }
}
</script>

<template>
  <svg ref="svg" class="plan" :class="{ compact }" :viewBox="vb" :style="{ '--k': k }" role="img"
       :aria-label="`План ${apt.name}`" @pointermove="move" @pointerup="up" @pointercancel="up">
    <defs>
      <pattern :id="`grid-${apt.id}-${variant}`" width="100" height="100" patternUnits="userSpaceOnUse">
        <path d="M100 0H0V100" fill="none" stroke="#1f2326" stroke-opacity=".07" stroke-width="1" />
        <path d="M50 0V100M0 50H100" fill="none" stroke="#1f2326" stroke-opacity=".035" stroke-width="1" />
      </pattern>
      <pattern :id="`hatch-${apt.id}-${variant}`" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="12" height="12" fill="#3b4146" />
        <path d="M0 0V12" stroke="#8a9298" stroke-width="4" />
      </pattern>
    </defs>

    <polygon :points="pts" fill="#fbfbf8" />
    <path v-for="r in roomPaths" :key="r.id" :d="r.d" :fill="r.color" />
    <polygon :points="pts" :fill="`url(#grid-${apt.id}-${variant})`" />

    <!-- мебель -->
    <g v-for="it in items" :key="it.p.id" class="item"
       :class="{ bad: hl.has(it.p.id), sel: selected === it.p.id, editable, colored: colors?.[it.p.id] }"
       :style="{ '--item-color': colors?.[it.p.id] }"
       :tabindex="editable && !compact ? 0 : -1" role="button"
       :aria-label="`${it.f.name}, ${it.fp.w} на ${it.fp.h} см`"
       @pointerdown.stop="down($event, it.p)" @keydown="key($event, it.p)">
      <rect :x="it.fp.x" :y="-(it.fp.y + it.fp.h)" :width="it.fp.w" :height="it.fp.h" rx="3" class="item-body" />
      <text v-if="!compact" :x="it.fp.x + it.fp.w / 2" :y="-(it.fp.y + it.fp.h / 2) + 4"
            text-anchor="middle" class="item-label">{{ shortName(it.f.name, Math.max(it.fp.w, 40)) }}</text>
    </g>

    <!-- внутренние стены -->
    <g v-for="w in walls" :key="w.key" :class="['wall', w.status, { bearing: w.loadBearing }]">
      <template v-if="w.status === 'removed'">
        <line :x1="w.line[0]" :y1="-w.line[1]" :x2="w.line[2]" :y2="-w.line[3]" class="wall-removed" />
      </template>
      <template v-else>
        <line v-for="(s, i) in solidParts(w.line, w.door)" :key="i"
              :x1="s[0]" :y1="-s[1]" :x2="s[2]" :y2="-s[3]"
              :stroke="w.loadBearing ? `url(#hatch-${apt.id}-${variant})` : undefined"
              class="wall-line" />
        <template v-if="w.door && !compact">
          <line :x1="w.door[0]" :y1="-w.door[1]" :x2="w.door[2]" :y2="-w.door[3]" class="door-gap" />
        </template>
      </template>
      <text v-if="!compact && w.status !== 'keep'"
            :x="(w.line[0] + w.line[2]) / 2 + (w.line[0] === w.line[2] ? 10 : 0)"
            :y="-(w.line[1] + w.line[3]) / 2 - (w.line[0] === w.line[2] ? 0 : 10)"
            class="wall-tag">{{ w.status === 'added' ? 'новая перегородка' : `убрать ${w.id}` }}</text>
    </g>

    <!-- контур, окна, вход -->
    <polygon :points="pts" class="outline" />
    <line v-for="(w, i) in apt.windows" :key="`w${i}`" :x1="w[0]" :y1="-w[1]" :x2="w[2]" :y2="-w[3]" class="window" />
    <line v-for="(w, i) in apt.windows" :key="`wi${i}`" :x1="w[0]" :y1="-w[1]" :x2="w[2]" :y2="-w[3]" class="window-inner" />
    <line :x1="apt.entry[0]" :y1="-apt.entry[1]" :x2="apt.entry[2]" :y2="-apt.entry[3]" class="entry" />

    <template v-if="!compact">
      <!-- площади комнат -->
      <text v-for="r in roomPaths" :key="`a${r.id}`" v-show="r.area >= 1.5"
            :x="r.label[0]" :y="-r.label[1]" class="room-area" text-anchor="middle">{{ fmtArea(r.area) }}</text>
      <!-- размеры по контуру -->
      <g v-for="(d, i) in dims" :key="`d${i}`" class="dim">
        <line :x1="d.ax" :y1="-d.ay" :x2="d.bx" :y2="-d.by" />
        <line :x1="d.ax - d.nx * 8" :y1="-(d.ay - d.ny * 8)" :x2="d.ax + d.nx * 8" :y2="-(d.ay + d.ny * 8)" />
        <line :x1="d.bx - d.nx * 8" :y1="-(d.by - d.ny * 8)" :x2="d.bx + d.nx * 8" :y2="-(d.by + d.ny * 8)" />
        <text :x="d.mx" :y="-d.my + 5" text-anchor="middle"
              :transform="d.vertical ? `rotate(-90 ${d.mx} ${-d.my})` : undefined">{{ fmtLen(d.len) }}</text>
      </g>
      <text :x="(apt.entry[0] + apt.entry[2]) / 2" :y="-(apt.entry[1] + apt.entry[3]) / 2 + (apt.entry[1] === 0 ? 26 : -14)"
            text-anchor="middle" class="entry-tag">вход</text>
    </template>
  </svg>
</template>

<style scoped>
.plan { width: 100%; height: 100%; display: block; user-select: none; touch-action: none; overflow: visible; }
.outline { fill: none; stroke: var(--ink); stroke-width: 7; stroke-linejoin: miter; }
.compact .outline { stroke-width: 10; }
.window { stroke: #fbfbf8; stroke-width: 9; }
.window-inner { stroke: var(--glass); stroke-width: 3.5; }
.compact .window, .compact .window-inner { stroke-width: 12; }
.entry { stroke: var(--cobalt); stroke-width: 11; stroke-linecap: butt; }
.entry-tag { font: 600 calc(15px * var(--k)) var(--font-ui); fill: var(--cobalt); }

.wall-line { stroke: var(--ink); stroke-width: 5; stroke-linecap: square; }
.bearing .wall-line { stroke-width: 12; }
.added .wall-line { stroke: var(--cobalt); stroke-width: 7; filter: drop-shadow(0 0 6px rgb(39 71 232 / .45)); }
.wall-removed { stroke: var(--signal); stroke-width: 4; stroke-dasharray: 10 8; }
.door-gap { stroke: var(--ink); stroke-opacity: .25; stroke-width: 1.5; stroke-dasharray: 3 4; }
.wall-tag { font: 600 calc(14px * var(--k)) var(--font-ui); paint-order: stroke; stroke: #fbfbf8; stroke-width: 4; }
.added .wall-tag { fill: var(--cobalt); }
.removed .wall-tag { fill: var(--signal); }

.item-body { fill: var(--item-color, var(--wood)); stroke: #8a6a40; stroke-width: 1.5; transition: fill .2s; }
.item.editable { cursor: grab; }
.item.editable:active { cursor: grabbing; }
.item-label { font: 500 calc(13px * var(--k)) var(--font-ui); fill: #3e2f1c; pointer-events: none; }
.colored .item-label { fill: var(--ink); paint-order: stroke; stroke: var(--board); stroke-width: 2; stroke-linejoin: round; }
.item.sel .item-body { stroke: var(--cobalt); stroke-width: 4; }
.item.bad .item-body { fill: var(--item-color, #f3b7ab); stroke: var(--signal); stroke-width: 4; animation: throb 1s ease-in-out infinite; }
.item:focus-visible { outline: none; }
.item:focus-visible .item-body { stroke: var(--cobalt); stroke-width: 5; stroke-dasharray: 6 4; }
@keyframes throb { 50% { fill: var(--item-color, #f7d3cb); stroke-width: 6; } }
@media (prefers-reduced-motion: reduce) { .item.bad .item-body { animation: none; } }

.room-area { font: 600 calc(19px * var(--k)) var(--font-display); fill: var(--ink); fill-opacity: .55; pointer-events: none; }
.dim line { stroke: var(--ink-2); stroke-width: 1.2; }
.dim text { font: 500 calc(15px * var(--k)) var(--font-ui); fill: var(--ink-2); font-variant-numeric: tabular-nums; }
</style>
