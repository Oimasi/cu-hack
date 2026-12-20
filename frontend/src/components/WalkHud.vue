<script setup lang="ts">
import { ref } from 'vue'

const props = defineProps<{
  mode: 'walk' | 'look' | 'tour'
  locked: boolean
  holding: string
  aim: string
  touch: boolean
}>()
const emit = defineEmits<{ exit: []; resume: []; go: []; grab: []; rotate: []; joy: [x: number, y: number] }>()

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
  <div class="hud" :class="mode">
    <template v-if="props.mode === 'tour'">
      <p class="pill">Экскурсия по квартире. Нажмите на экран, чтобы остановить</p>
    </template>

    <template v-else-if="props.mode === 'look'">
      <p class="pill">Вид глазами человечка. Вращайте обзор мышью или пальцем</p>
      <div class="actions">
        <button class="btn btn--primary" @click="emit('go')">Идти отсюда</button>
        <button class="btn btn--light" @click="emit('exit')">Выйти</button>
      </div>
    </template>

    <template v-else>
      <div class="cross" :class="{ aim: !!aim, hold: !!holding }" aria-hidden="true" />
      <p v-if="holding" class="pill hold">Несёте: {{ holding }}. {{ touch ? 'Кнопка «Поставить»' : 'Клик — поставить, R — повернуть' }}</p>
      <p v-else-if="aim" class="pill">{{ aim }}. {{ touch ? 'Кнопка «Взять»' : 'Клик или E — взять' }}</p>

      <div v-if="!locked && !touch" class="paused">
        <p>Прогулка на паузе</p>
        <button class="btn btn--primary" @click="emit('resume')">Продолжить прогулку</button>
        <button class="btn btn--light" @click="emit('exit')">Выйти</button>
        <p class="keys">W A S D — идти, Shift — быстрее, мышь — смотреть, клик — взять или поставить, R — повернуть, Esc — пауза</p>
      </div>

      <template v-if="touch">
        <div class="joy" @pointerdown="jdown" @pointermove="jmove" @pointerup="jup" @pointercancel="jup" aria-label="Джойстик">
          <span class="knob" :style="{ transform: `translate(${knob.x}px, ${knob.y}px)` }" />
        </div>
        <div class="tbtns">
          <button class="btn btn--light" @click="emit('grab')">{{ holding ? 'Поставить' : 'Взять' }}</button>
          <button v-if="holding" class="btn btn--light" @click="emit('rotate')">Повернуть</button>
          <button class="btn btn--light" @click="emit('exit')">Выйти</button>
        </div>
      </template>
      <button v-else-if="locked" class="btn btn--light exit" @click="emit('exit')">Выйти из прогулки</button>
    </template>
  </div>
</template>

<style scoped>
.hud { position: absolute; inset: 0; pointer-events: none; display: grid; place-items: center; }
.hud > * { pointer-events: auto; }
.pill {
  position: absolute; top: 16px; left: 50%; transform: translateX(-50%); margin: 0; padding: 8px 16px; border-radius: 999px;
  background: rgb(31 35 38 / .8); color: #fff; font-weight: 500; font-size: 14px; white-space: nowrap; max-width: calc(100% - 24px);
  overflow: hidden; text-overflow: ellipsis; pointer-events: none;
}
.pill.hold { background: var(--cobalt); }
.tour .pill { pointer-events: none; }
.cross { width: 22px; height: 22px; position: relative; pointer-events: none; }
.cross::before, .cross::after { content: ''; position: absolute; background: #fff; box-shadow: 0 0 0 1px rgb(0 0 0 / .35); }
.cross::before { left: 10px; top: 0; width: 2px; height: 22px; }
.cross::after { top: 10px; left: 0; height: 2px; width: 22px; }
.cross.aim::before, .cross.aim::after { background: var(--cobalt); }
.cross.hold { outline: 2px solid var(--cobalt); border-radius: 50%; outline-offset: 6px; }
.btn--light { background: rgb(251 251 248 / .92); border-color: transparent; color: var(--ink); }
.btn--light:hover { background: #fff; color: var(--ink); }
.actions { position: absolute; bottom: 20px; left: 50%; transform: translateX(-50%); display: flex; gap: 8px; }
.exit { position: absolute; top: 14px; right: 14px; }
.paused {
  display: grid; gap: 10px; justify-items: center; padding: 24px 28px; border-radius: var(--r-l);
  background: rgb(31 35 38 / .78); color: #fff; text-align: center; max-width: 440px;
}
.paused p { margin: 0; }
.paused > p:first-child { font: 600 20px var(--font-display); }
.keys { font-size: 13px; color: #c8cdd0; line-height: 1.5; }
.joy {
  position: absolute; left: 22px; bottom: 26px; width: 120px; height: 120px; border-radius: 50%;
  background: rgb(251 251 248 / .35); border: 2px solid rgb(251 251 248 / .7); display: grid; place-items: center; touch-action: none;
}
.knob { width: 48px; height: 48px; border-radius: 50%; background: rgb(251 251 248 / .95); box-shadow: var(--shadow); }
.tbtns { position: absolute; right: 16px; bottom: 26px; display: grid; gap: 8px; }
</style>
