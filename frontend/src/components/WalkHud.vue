<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { CATALOG } from '../catalog'

const props = defineProps<{
  mode: 'walk' | 'look' | 'tour'
  locked: boolean
  holding: string
  aim: string
  touch: boolean
  blocked: boolean
  message: string
}>()
const emit = defineEmits<{ exit: []; resume: []; go: []; grab: []; rotate: []; jump: []; place: [slot: number]; joy: [x: number, y: number] }>()

const slots = CATALOG.slice(0, 9)
const selected = ref(0)
const icons: Record<string, string> = {
  single: 'M7 5h18v12H7z M5 14h22v11h-3v-3H8v3H5z M10 9v4h12V9z',
  bed: 'M3 5h26v13H3z M1 15h30v10h-3v-3H4v3H1z M6 9v4h9V9z M17 9v4h9V9z',
  dining: 'M6 11h20v3h-2v11h-2V14H10v11H8V14H6z M1 10h2v7h4v2H3v6H1z M31 10h-2v7h-4v2h4v6h2z',
  long: 'M1 10h30v3h-2v12h-3V13h-9v12h-2V13H6v12H3V13H1z',
  desk: 'M8 4h16v9h-7v2h13v3h-2v8h-3v-8H13v7H4v-7H2v-3h13v-2H8z M10 6v5h12V6z',
  wardrobe: 'M5 2h22v26H5z M15 4v22h2V4z M11 13v5h2v-5z M19 13v5h2v-5z',
  armchair: 'M7 13V8Q7 4 11 4h10q4 0 4 4v5h-4v4H11v-4z M4 14h5v5h14v-5h5v10h-3v3h-3v-3H10v3H7v-3H4z',
  sofa: 'M4 14V9q0-3 3-3h8v10H8v-2z M17 6h8q3 0 3 3v5h-4v2h-7z M1 15h5v3h20v-3h5v9h-3v2h-3v-2H7v2H4v-2H1z',
  shelving: 'M5 2h22v26H5z M8 5v5h16V5z M8 12v5h16v-5z M8 19v6h16v-6z M10 6h2v4h-2z M13 6h3v4h-3z M19 13h3v4h-3z',
}

const intro = ref(false)
let timer = 0
watch(() => props.mode === 'walk' && props.locked, active => {
  if (!active || sessionStorage.getItem('metrazh-walk-help')) return
  sessionStorage.setItem('metrazh-walk-help', '1')
  intro.value = true
  timer = window.setTimeout(() => { intro.value = false }, 8500)
}, { immediate: true })

function onKey(e: KeyboardEvent) {
  if (props.mode !== 'walk' || !props.locked || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
  if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]')) return
  if (/^Digit[1-9]$/.test(e.code)) selected.value = Number(e.code.slice(-1)) - 1
  if (e.code === 'KeyQ' && !props.holding) emit('place', selected.value)
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => { window.removeEventListener('keydown', onKey); clearTimeout(timer) })

// виртуальный джойстик для телефона
const knob = ref({ x: 0, y: 0 })
let joyId = -1, cx = 0, cy = 0
function jdown(e: PointerEvent) {
  joyId = e.pointerId
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
  cx = r.left + r.width / 2; cy = r.top + r.height / 2
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  jmove(e)
}
function jmove(e: PointerEvent) {
  if (e.pointerId !== joyId) return
  let dx = e.clientX - cx, dy = e.clientY - cy
  const d = Math.hypot(dx, dy), max = 44
  if (d > max) { dx = (dx / d) * max; dy = (dy / d) * max }
  knob.value = { x: dx, y: dy }
  emit('joy', dx / max, -dy / max)
}
function jup() { joyId = -1; knob.value = { x: 0, y: 0 }; emit('joy', 0, 0) }
</script>

<template>
  <div class="hud" :class="[mode, { touch, blocked }]">
    <p v-if="mode === 'tour'" class="pill">Экскурсия по квартире. Нажмите на экран, чтобы остановить</p>
    <template v-else-if="mode === 'look'">
      <p class="pill">Вращайте обзор мышью или пальцем</p>
      <div class="actions">
        <button class="btn btn--primary" @click="emit('go')">Идти отсюда</button>
        <button class="btn btn--light" @click="emit('exit')">Выйти</button>
      </div>
    </template>

    <template v-else>
      <div v-if="locked" class="cross" :class="{ aim: !!aim, hold: !!holding }" aria-hidden="true" />
      <div class="info">
        <button v-if="touch" class="btn btn--small btn--light" @click="emit('exit')">Выйти</button>
        <p v-if="message" class="pill" role="status">{{ message }}</p>
        <p v-else-if="holding" class="pill held">
          <b>{{ holding }}</b>
          {{ blocked ? 'Место занято или за стеной' : touch ? 'Можно поставить' : 'Клик — поставить · R — повернуть' }}
        </p>
        <p v-else-if="aim" class="pill"><b>{{ aim }}</b> {{ touch ? 'Можно взять' : 'Клик или E — взять' }}</p>
        <p v-else-if="intro && locked" class="pill">
          {{ touch ? 'Джойстик — идти, свайп справа — смотреть. Наведите прицел на мебель, чтобы взять её.' :
            'WASD — идти, мышь — смотреть, клик — взять, 1–9 — выбрать мебель, Q — поставить, Esc — пауза' }}
        </p>
      </div>

      <div v-if="!locked && !touch" class="paused">
        <b>Прогулка на паузе</b>
        <p>Shift — бег · C — присесть · Пробел — прыжок<br>R или колесо — повернуть мебель</p>
        <div>
          <button class="btn btn--primary" @click="emit('resume')">Продолжить прогулку</button>
          <button class="btn btn--light" @click="emit('exit')">Выйти</button>
        </div>
      </div>

      <template v-if="touch">
        <div class="joy" @pointerdown="jdown" @pointermove="jmove" @pointerup="jup" @pointercancel="jup" aria-label="Джойстик">
          <span class="knob" :style="{ transform: `translate(${knob.x}px, ${knob.y}px)` }" />
        </div>
        <div class="tbtns">
          <button class="btn btn--light" @click="emit('jump')">Прыжок</button>
          <button v-if="holding" class="btn btn--light" @click="emit('rotate')">Повернуть</button>
          <button class="btn btn--light" :disabled="holding ? blocked : !aim" @click="emit('grab')">
            {{ holding ? 'Поставить' : 'Взять' }}
          </button>
        </div>
      </template>
      <div class="inventory">
        <div v-if="!holding" class="item">
          <span>{{ slots[selected].name }}</span>
          <button class="btn btn--primary btn--small" @click="emit('place', selected)">
            <kbd v-if="!touch">Q</kbd> Поставить новый
          </button>
        </div>
        <div class="slots" role="group" aria-label="Выбор мебели">
          <button v-for="(item, i) in slots" :key="item.kind" :aria-label="item.name" :title="item.name"
                  :aria-pressed="i === selected" @click="selected = i">
            <small v-if="!touch">{{ i + 1 }}</small>
            <svg viewBox="0 0 32 30" aria-hidden="true"><path :d="icons[item.kind]" fill="currentColor" fill-rule="evenodd" /></svg>
          </button>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.hud {
  --shade: color-mix(in srgb, var(--ink) 86%, transparent);
  --light: color-mix(in srgb, var(--board) 94%, transparent);
  position: absolute; inset: 0; pointer-events: none; display: grid; place-items: center; container-type: size;
}
button, .joy, .slots { pointer-events: auto; }
.info, .look .pill, .tour .pill { position: absolute; top: 10px; left: 10px; max-width: min(340px, 53%); }
.info { display: grid; gap: 6px; justify-items: start; }
.pill, .paused, .item, .slots {
  margin: 0; background: var(--shade); color: var(--board); box-shadow: var(--shadow); border-radius: var(--r-m);
}
.pill { padding: 9px 13px; font-size: 13px; font-weight: 500; }
.pill b { display: block; font-size: 15px; }
.pill.held { background: var(--cobalt); }
.blocked .held { background: var(--signal-soft); color: var(--signal); }
.cross { width: 22px; height: 22px; position: relative; }
.cross::before, .cross::after { content: ''; position: absolute; background: var(--board); box-shadow: 0 0 2px 1px var(--ink-2); }
.cross::before { left: 10px; width: 2px; height: 22px; }
.cross::after { top: 10px; height: 2px; width: 22px; }
.cross.aim::before, .cross.aim::after { background: var(--cobalt); }
.cross.hold { outline: 2px solid var(--cobalt); border-radius: 50%; outline-offset: 6px; }
.blocked .hold { outline-color: var(--signal); }
.btn--light, .btn--light:disabled { background: var(--light); border-color: transparent; color: var(--ink); }
.btn--light:hover { background: var(--board); color: var(--cobalt); }
.actions, .paused > div { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; }
.actions { position: absolute; bottom: 16px; width: 100%; }
.paused { padding: 18px; text-align: center; max-width: 95%; }
.paused b { font: 600 18px var(--font-display); }
.paused p { font-size: 13px; margin: 8px 0 14px; }
.inventory { position: absolute; bottom: 10px; width: min(540px, 96%); display: grid; justify-items: center; gap: 6px; }
.item { display: flex; align-items: center; gap: 10px; padding: 3px 3px 3px 12px; font-size: 13px; font-weight: 600; }
.item .btn { border-radius: var(--r-m); }
kbd { font: 700 12px var(--font-ui); border: 1px solid currentColor; border-radius: var(--r-s); padding: 0 4px; }
.slots { width: 100%; display: flex; gap: 3px; padding: 5px; overflow-x: auto; scrollbar-width: none; }
.slots button {
  flex: 1 0 0; min-width: 0; display: grid; place-items: center; position: relative; height: clamp(42px, 9cqw, 54px);
  border-radius: var(--r-s); background: var(--light); color: var(--ink); padding: 9px 4px 1px; border: 0; cursor: pointer;
}
.slots button:hover { background: var(--cobalt-soft); }
.slots button[aria-pressed=true] { color: var(--board); background: var(--cobalt); box-shadow: 0 0 0 2px var(--board); }
.slots svg { width: min(32px, 100%); max-height: 100%; }
.slots small { position: absolute; top: 1px; left: 4px; font-weight: 700; font-size: 10px; }
.touch .slots { touch-action: pan-x; }
.touch .slots button { min-width: 52px; padding: 6px; height: 46px; }
.joy {
  position: absolute; left: 14px; bottom: 122px; width: 116px; height: 116px; border-radius: 50%;
  background: color-mix(in srgb, var(--board) 35%, transparent); border: 2px solid var(--light);
  display: grid; place-items: center; touch-action: none;
}
.knob { width: 46px; height: 46px; border-radius: 50%; background: var(--light); box-shadow: var(--shadow); }
.tbtns { position: absolute; right: 12px; bottom: 122px; display: grid; gap: 6px; }
@container (max-width: 420px) {
  .item { gap: 6px; font-size: 12px; }
  .item .btn { font-size: 12px; padding: 0 9px; }
  .pill { font-size: 12px; padding: 7px 9px; }
}
@container (max-height: 440px) {
  .paused p { display: none; }
  .paused { padding: 10px; }
  .joy, .tbtns { bottom: 10px; }
  .touch .inventory { width: max(120px, calc(100% - 280px)); }
  .touch .item span { display: none; }
}
</style>
