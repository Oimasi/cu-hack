<script setup lang="ts">
import { computed } from 'vue'
import { computeRooms, footprint, roomAt, solidParts, wallsFor } from '../geometry'
import type { WalkPose } from '../scene'
import type { Apartment, Plan, Variant } from '../types'

const props = defineProps<{
  apt: Apartment
  plan: Plan | null
  variant: Variant
  pose: WalkPose
  locked: boolean
}>()
const emit = defineEmits<{ visit: [id: number] }>()
const walls = computed(() => wallsFor(props.apt, props.variant, props.plan).filter(w => w.status !== 'removed'))
const lines = computed(() => walls.value.flatMap(w => solidParts(w.line, w.door)))
const map = computed(() => computeRooms(props.apt, walls.value))
const rooms = computed(() => map.value.rooms.filter(r => r.area >= 1.5))
const boxes = computed(() => (props.plan?.items ?? []).flatMap(p => {
  const f = props.apt.furniture.find(f => f.id === p.id)
  return f ? [footprint(f, p)] : []
}))
const unit = computed(() => Math.max(map.value.box.w / 180, map.value.box.h / 130))
const viewBox = computed(() => {
  const { x, y, w, h } = map.value.box
  const u = unit.value
  return [x + w / 2 - 100 * u, -y - h / 2 - 75 * u, 200 * u, 150 * u].join(' ')
})

function visit(e: MouseEvent) {
  const matrix = (e.currentTarget as SVGSVGElement).getScreenCTM()
  if (!matrix) return
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse())
  const id = roomAt(map.value, p.x, -p.y)
  if (id >= 0) emit('visit', id)
}
</script>

<template>
  <div class="minimap">
    <svg :viewBox="viewBox" aria-label="План квартиры. Выберите комнату для перехода" @click="visit">
      <g transform="scale(1 -1)">
        <polygon :points="apt.outline.join(' ')" class="outline" />
        <rect v-for="(b, i) in boxes" :key="i" :x="b.x" :y="b.y" :width="b.w" :height="b.h" class="furniture" />
        <line v-for="([x, y, x2, y2], i) in lines" :key="i" :x1="x" :x2="x2" :y1="y" :y2="y2" />
      </g>
      <g v-for="(room, i) in rooms" :key="room.id" role="button" tabindex="0"
         :transform="`translate(${room.label[0]} ${-room.label[1]}) scale(${unit})`"
         @click.stop="emit('visit', room.id)" @keydown.enter.prevent="emit('visit', room.id)"
         @keydown.space.prevent="emit('visit', room.id)">
        <text y="-11" text-anchor="middle">Комната {{ i + 1 }}</text>
      </g>
      <g class="player" :transform="`translate(${pose.x} ${-pose.y}) rotate(${-pose.yaw * 180 / Math.PI}) scale(${unit})`">
        <path d="M0 0 -18 -25 Q0 -37 18 -25Z" opacity=".24" />
        <path d="M0 -10 7 8 0 5 -7 8Z" class="arrow" />
      </g>
    </svg>
    <span v-if="locked">Esc — выбрать комнату</span>
  </div>
</template>

<style scoped>
.minimap {
  position: absolute; top: 10px; right: 10px; width: clamp(138px, 32%, 210px); max-width: 44%;
  border-radius: var(--r-m); background: color-mix(in srgb, var(--board) 90%, transparent);
  box-shadow: var(--shadow); overflow: hidden;
}
svg { width: 100%; cursor: pointer; touch-action: manipulation; }
.outline, line { stroke: var(--ink); stroke-width: 2; fill: var(--paper); vector-effect: non-scaling-stroke; }
.furniture { fill: var(--wood); stroke: var(--ink-2); stroke-width: .6; vector-effect: non-scaling-stroke; }
text { font: 650 13px var(--font-ui); fill: var(--ink); stroke: var(--board); stroke-width: 4; paint-order: stroke; }
g:hover > text, g:focus-visible > text { fill: var(--cobalt); }
.player { fill: var(--cobalt); pointer-events: none; }
.arrow { stroke: var(--board); stroke-width: 2; stroke-linejoin: round; }
span { display: block; text-align: center; font-size: 11px; color: var(--ink-2); padding-bottom: 6px; }
@media (max-height: 600px) { .minimap { width: 120px; } }
</style>
