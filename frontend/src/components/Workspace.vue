<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { requestCommand, type Action } from '../commands'
import { bbox, computeRooms, fmtArea, planViewBox, rotated, totalArea, wallsFor, type Box } from '../geometry'
import {
  download, exportResults, inputsChanged, moveItem, planOf, recalc, selected, state, toast,
} from '../store'
import type { WalkPose, WalkState } from '../scene'
import type { Furniture, Placed, Variant } from '../types'
import AptRail from './AptRail.vue'
import CommandBar from './CommandBar.vue'
import Inspector from './Inspector.vue'
import ItemCard from './ItemCard.vue'
import Maquette from './Maquette.vue'
import MiniMap from './MiniMap.vue'
import PlanSvg from './PlanSvg.vue'
import ShareDialog from './ShareDialog.vue'
import WalkHud from './WalkHud.vue'

const emit = defineEmits<{ add: [] }>()

const st = computed(() => selected())
const variant = ref<Variant>('base')
const view = ref<'3d' | '2d' | 'compare'>('3d')
const fullWalls = ref(false)
const sel = ref('')
const cardOpen = ref(false)
const maq = ref<InstanceType<typeof Maquette>>()
const canvas = ref<HTMLDivElement>()
const byApartment = new Map<string, Record<string, string>>()
const colors = ref<Record<string, string>>({})
const selectedItem = computed(() => st.value?.apt.furniture.find(f => f.id === sel.value))
const share = ref<{ shot: string } | null>(null)
const hud = ref<({ mode: 'walk' | 'look' | 'tour' } & WalkState) | null>(null)
const pose = ref<WalkPose>()
const idle = { locked: true, holding: '', aim: '', message: '', blocked: false }
const personAt = ref<[number, number] | null>(null)
const placing = ref(false)
let userPicked = false
let revealTimer = 0

const plans = computed(() => ({
  base: st.value ? planOf(st.value, 'base') : null,
  remodel: st.value ? planOf(st.value, 'remodel') : null,
}))
const highlights = computed(() => st.value?.reports[variant.value]?.violations.flatMap(v => v.items) ?? [])
const rooms = computed(() => {
  if (!st.value) return []
  const map = computeRooms(st.value.apt, wallsFor(st.value.apt, variant.value, plans.value[variant.value]))
  return map.rooms.filter(r => r.area >= 1.5)
})

const wide = computed(() => {
  if (!st.value) return false
  const xs = st.value.apt.outline.map(p => p[0]), ys = st.value.apt.outline.map(p => p[1])
  return (Math.max(...xs) - Math.min(...xs)) / (Math.max(...ys) - Math.min(...ys)) > 1.25
})
const missing = computed(() => {
  const p = st.value?.current?.[variant.value] as { reason?: string } | undefined
  return p && typeof p.reason === 'string' ? p.reason : ''
})
const done = computed(() => state.apartments.filter(a => a.status === 'done').length)
const failed = computed(() => state.apartments.filter(a => a.status === 'error').length)
const canExport = computed(() => !state.running && state.apartments.some(a => a.auto))

function setVariant(v: Variant) { userPicked = true; variant.value = v }

function selectItem(id: string) {
  userPicked = true
  sel.value = id
  cardOpen.value = true
}
function closeCard() {
  cardOpen.value = false
  sel.value = ''
}
function replaceItem(size: Furniture['size']) {
  if (!st.value || !selectedItem.value) return
  selectedItem.value.size = [...size]
  inputsChanged(st.value)
}
function cardPosition() {
  if (view.value !== '2d') return maq.value?.screenPos(sel.value) ?? null
  const rect = canvas.value?.querySelector('figure.on .item.sel .item-body')?.getBoundingClientRect()
  if (!rect) return null
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
}

// Ползунок меняет только видимую часть макета. Оба слоя занимают всю область.
const split = ref(50)
const initialBox = computed(() => st.value ? planViewBox(bbox(st.value.apt.outline)) : undefined)
const zoomBox = ref<Box>()
const topBox = computed(() => view.value === 'compare' ? zoomBox.value ?? initialBox.value : undefined)
const pointers = new Map<number, PointerEvent>()
let tapped = ''

watch(view, () => {
  pointers.clear()
  if (hud.value) exitMode()
  closeCard()
  placing.value = false
})

function slide(e: PointerEvent) {
  const el = e.currentTarget as HTMLElement
  if (e.type === 'pointerdown') el.setPointerCapture(e.pointerId)
  if (!el.hasPointerCapture(e.pointerId)) return
  const r = canvas.value!.getBoundingClientRect()
  split.value = Math.max(0, Math.min(100, (e.clientX - r.left) / r.width * 100))
}
function slideKey(e: KeyboardEvent) {
  const positions: Record<string, number> = { ArrowLeft: split.value - 5, ArrowRight: split.value + 5, Home: 0, End: 100 }
  if (!Object.hasOwn(positions, e.key)) return
  e.preventDefault()
  split.value = Math.max(0, Math.min(100, positions[e.key]))
}
function zoom(e: WheelEvent) {
  if (!topBox.value) return
  e.preventDefault()
  transformBox(e.clientX, e.clientY, Math.exp(e.deltaY * 0.0015))
}

// Оставляем точку под курсором или серединой щипка на том же месте плана.
function transformBox(x: number, y: number, factor: number, dx = 0, dy = 0) {
  const b = topBox.value, base = initialBox.value
  if (!b || !base || !canvas.value) return
  const r = canvas.value.getBoundingClientRect()
  const scale = Math.max(b.w / r.width, b.h / r.height)
  const w = Math.max(base.w / 6, Math.min(base.w * 2, b.w * factor))
  const h = w * base.h / base.w
  zoomBox.value = {
    x: b.x + (b.w - w) / 2 + ((x - r.left - r.width / 2) * (1 - w / b.w) - dx) * scale,
    y: b.y + (b.h - h) / 2 + ((y - r.top - r.height / 2) * (1 - w / b.w) - dy) * scale,
    w, h,
  }
}
function gestureStart(e: PointerEvent) {
  tapped = ''
  ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
  pointers.set(e.pointerId, e)
}
function gestureMove(e: PointerEvent) {
  const prev = pointers.get(e.pointerId)
  if (!prev) return
  const dx = e.clientX - prev.clientX, dy = e.clientY - prev.clientY
  if (tapped && Math.hypot(dx, dy) < 5) return
  tapped = ''
  pointers.set(e.pointerId, e)
  const other = [...pointers.values()].find(p => p.pointerId !== e.pointerId)
  if (!other) return transformBox(e.clientX, e.clientY, 1, dx, dy)
  const distance = (p: PointerEvent) => Math.max(1, Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY))
  transformBox((e.clientX + other.clientX) / 2, (e.clientY + other.clientY) / 2, distance(prev) / distance(e), dx / 2, dy / 2)
}
function gestureEnd(e: PointerEvent) {
  pointers.delete(e.pointerId)
  if (tapped && e.type === 'pointerup') selectItem(tapped)
  tapped = ''
}

// Сначала собираем вариант без ремонта, затем показываем, что меняет перепланировка.
watch(() => [st.value?.id, st.value?.status] as const, ([id, status], old) => {
  if (id !== old?.[0]) {
    zoomBox.value = undefined
    colors.value = byApartment.get(id ?? '') ?? Object.create(null)
    if (id) byApartment.set(id, colors.value)
    userPicked = false
    variant.value = 'base'
    closeCard()
    personAt.value = null
    placing.value = false
    hud.value = null
  }
  clearTimeout(revealTimer)
  if (status === 'done' && !userPicked && plans.value.remodel) {
    revealTimer = window.setTimeout(() => { if (!userPicked) variant.value = 'remodel' }, id !== old?.[0] ? 5200 : 2600)
  }
}, { immediate: true })

function onMove(p: Placed) {
  if (st.value) moveItem(st.value, variant.value, p)
}
function onMovePlan(v: Variant, p: Placed) {
  if (v !== variant.value) setVariant(v)
  if (st.value) moveItem(st.value, v, p)
}

function rotateSelected() {
  const s = st.value
  if (!s || !sel.value) return
  const f = s.apt.furniture.find(x => x.id === sel.value)
  const p = planOf(s, variant.value)?.items.find(i => i.id === sel.value)
  if (f && p) moveItem(s, variant.value, rotated(f, p))
}

function onKey(e: KeyboardEvent) {
  if (hud.value) return
  if (e.key === 'Escape') closeCard()
  const t = e.target as HTMLElement
  if (t.closest('input, textarea, select, [contenteditable]')) return
  if ((e.key === 'r' || e.key === 'R' || e.key === 'к' || e.key === 'К') && view.value === '3d') { e.preventDefault(); rotateSelected() }
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => { window.removeEventListener('keydown', onKey); clearTimeout(revealTimer) })

// ---------- команды текстом и голосом ----------
async function executeCommand(text: string) {
  const s = st.value
  if (!s) throw new Error('Сначала выберите квартиру.')
  const v = variant.value
  const plan = planOf(s, v)
  const snapshot = JSON.stringify([s.apt, plan])
  const result = await requestCommand(text, s.apt, v, plan)
  if (st.value !== s || variant.value !== v || planOf(s, v) !== plan || JSON.stringify([s.apt, plan]) !== snapshot) {
    throw new Error('План изменился. Повторите команду.')
  }
  if ('items' in result && plan) {
    plan.items = result.items
    s.edited = true
    s.reports[v] = result.report
    s.checkError[v] = ''
  } else if ('actions' in result) runActions(result.actions)
  return result.said
}

function runActions(actions: Action[]) {
  const s = st.value
  if (!s) return
  let composition = false, inputs = false
  for (const a of actions) {
    switch (a.type) {
      case 'addFurniture': s.apt.furniture.push(a.item); composition = inputs = true; break
      case 'removeFurniture':
        s.apt.furniture = s.apt.furniture.filter(f => f.id !== a.id)
        s.apt.wishes = s.apt.wishes.filter(w => !w.items.includes(a.id))
        inputs = true; break
      case 'resize': { const f = s.apt.furniture.find(x => x.id === a.id); if (f) { f.size = a.size; inputs = true } break }
      case 'required': { const f = s.apt.furniture.find(x => x.id === a.id); if (f) { f.required = a.value; inputs = true } break }
      case 'addWish':
        if (s.apt.wishes.some(w => w.id === a.wish.id)) break
        s.apt.wishes.push(a.wish); inputs = true; break
      case 'removeWish': s.apt.wishes = s.apt.wishes.filter(w => w.id !== a.id); inputs = true; break
      case 'variant': setVariant(a.value); break
      case 'walk': startWalk(); break
      case 'tour': startTour(); break
      case 'recalc': composition = true; break
    }
  }
  if (inputs) inputsChanged(s)
  // новый предмет можно поставить только пересчётом
  if (composition) recalc(s)
}

// ---------- режимы 3D ----------
async function ensure3d() {
  if (view.value !== '3d') { view.value = '3d'; await nextTick() }
  return maq.value?.ready
}
async function startWalk() {
  if (!await ensure3d()) return
  userPicked = true
  hud.value = { mode: 'walk', ...idle, locked: false }
  maq.value?.startWalk()
}
async function startTour() {
  if (!await ensure3d()) return
  hud.value = { mode: 'tour', ...idle }
  maq.value?.tour()
}
function startPlacing() {
  placing.value = true
  maq.value?.startPlacing()
  toast('Нажмите на свободное место на полу')
}
function onPerson(x: number, y: number) { placing.value = false; personAt.value = [x, y] }
function lookFromPerson() {
  userPicked = true
  hud.value = { mode: 'look', ...idle }
  maq.value?.startLook()
}
function exitMode() {
  if (hud.value?.mode === 'walk') maq.value?.stopWalk()
  else if (hud.value?.mode === 'look') maq.value?.stopLook()
  else if (hud.value?.mode === 'tour') maq.value?.stopTour()
  hud.value = null
}
function goFromLook() {
  userPicked = true
  hud.value = { mode: 'walk', ...idle, locked: false }
  maq.value?.startWalk()
}
function onPlaceNew(item: Furniture, placed: Placed) {
  const s = st.value
  if (!s) return
  const plan = planOf(s, variant.value)
  if (!plan || s.apt.furniture.some(f => f.id === item.id)) return
  s.apt.furniture.push(item)
  plan.items.push(placed)
  inputsChanged(s)
}
function visitRoom(id: number) {
  if (!maq.value?.visitRoom(id)) toast('В комнате нет свободного места')
}
function onWalk(s: WalkState | null) {
  if (!s) { if (hud.value?.mode === 'walk') hud.value = null; return }
  hud.value = { mode: 'walk', ...s }
}
function onLook(on: boolean) { if (!on && hud.value?.mode === 'look') hud.value = null }
const touch = matchMedia('(pointer: coarse)').matches

function openShare() {
  const shot = view.value === '3d' ? maq.value?.snapshot() ?? '' : ''
  share.value = { shot }
}
function exportAll() {
  download('results.json', exportResults())
  toast('results.json скачан: исходный автоматический расчёт')
}
</script>

<template>
  <div class="ws">
    <header class="top">
      <button class="logo" title="На главную" @click="emit('add')">Метраж</button>
      <div class="batch" role="status">
        <span class="bname">{{ state.batchName || 'Мои квартиры' }}</span>
        <span class="progress" aria-hidden="true">
          <span v-for="a in state.apartments" :key="a.id" :class="['seg-' + a.status]" />
        </span>
        <span class="pcount">
          {{ done }} из {{ state.apartments.length }} готово<template v-if="failed">, ошибок {{ failed }}</template>
        </span>
      </div>
      <div class="acts">
        <button class="btn btn--small" :disabled="!st?.current" @click="openShare">Поделиться</button>
        <button class="btn btn--small btn--primary" :disabled="!canExport" @click="exportAll">Скачать results.json</button>
      </div>
    </header>

    <AptRail class="rail" @add="emit('add')" />

    <main v-if="st" class="stage">
      <div class="toolbar">
        <div class="title">
          <h1>{{ st.apt.name }}</h1>
          <span class="facts">{{ st.id }}, {{ fmtArea(totalArea(st.apt)) }}, комнат {{ rooms.length }}</span>
        </div>
        <div class="tools">
          <div class="seg" role="group" aria-label="Вид">
            <button :aria-pressed="view === '3d'" @click="view = '3d'">3D-макет</button>
            <button :aria-pressed="view === '2d'" @click="view = '2d'">Два плана</button>
            <button :aria-pressed="view === 'compare'" @click="view = 'compare'">Чертёж и 3D</button>
          </div>
          <div v-if="view !== '2d'" class="seg" role="group" aria-label="Вариант">
            <button :aria-pressed="variant === 'base'" @click="setVariant('base')">Без ремонта</button>
            <button :aria-pressed="variant === 'remodel'" @click="setVariant('remodel')">С перепланировкой</button>
          </div>
        </div>
      </div>

      <div ref="canvas" class="canvas" :class="view" @wheel="zoom">
        <!-- Единая область жестов и выбора предметов по контуру для обеих половин. -->
        <div v-if="topBox" class="drawing" @pointerdown.capture="gestureStart" @pointermove="gestureMove"
             @pointerup="gestureEnd" @pointercancel="gestureEnd" @lostpointercapture="gestureEnd">
          <PlanSvg :apt="st.apt" :plan="plans[variant]" :variant="variant" :view-box="topBox" :colors="colors"
                   :highlights="highlights" :selected="sel" :editable="false"
                   @select="id => { if (pointers.size === 1) tapped = id }" />
        </div>
        <Maquette v-show="view !== '2d'" ref="maq" :key="st.id" :apt="st.apt" :plans="plans" :variant="variant" :build-key="st.buildKey"
                  :top-box="topBox" :colors="colors" :style="topBox ? { clipPath: 'inset(0 0 0 ' + split + '%)' } : undefined"
                  :highlights="highlights" :selected="sel" :full-walls="fullWalls"
                  @place-new="onPlaceNew" @walk-pose="pose = $event"
                  @move="onMove" @select="selectItem" @walk="onWalk" @look="onLook"
                  @tour-end="hud = null" @person="onPerson" />
        <template v-if="view !== '2d'">
          <template v-if="topBox">
            <button class="divider" role="slider" aria-label="Доля чертежа" aria-valuemin="0" aria-valuemax="100"
                    :aria-valuenow="Math.round(split)" :aria-valuetext="`Чертёж ${Math.round(split)}%, 3D ${100 - Math.round(split)}%`"
                    :style="{ left: split + '%' }" @pointerdown="slide" @pointermove="slide" @keydown="slideKey">
              <svg viewBox="0 0 40 40" aria-hidden="true"><path d="m16 14-6 6 6 6m8-12 6 6-6 6" /></svg>
            </button>
            <button v-if="zoomBox" class="btn btn--small reset" @click="zoomBox = undefined">Весь план</button>
          </template>
          <div v-if="st.status === 'solving'" class="live chip chip--live"><span class="spin" />{{ st.phase || 'Считаем' }}</div>
          <div v-else-if="missing && !hud" class="errbox">
            <b>{{ variant === 'base' ? 'Без ремонта' : 'С перепланировкой' }} вариант не найден.</b> {{ missing }}
          </div>
          <div v-else-if="st.status === 'error'" class="errbox">
            <b>Не удалось рассчитать {{ st.id }}.</b> {{ st.error }}
          </div>

          <template v-if="!hud && !topBox && maq?.ready">
            <div class="dock" role="toolbar" aria-label="Режимы просмотра">
              <button class="mode" @click="startTour" title="Камера сама проведёт по квартире">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18c3-7 6-10 8-10s5 3 8 10" /><circle cx="12" cy="8" r="2" /></svg>
                <span>Экскурсия</span>
              </button>
              <button class="mode" @click="startWalk" title="Ходите по квартире и переставляйте мебель">
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="13" cy="4.5" r="2" /><path d="M10 21l2-6 3 2v4M8 12l3-4 4 2 2 3M12 15l-1-5" /></svg>
                <span>Прогулка</span>
              </button>
              <button class="mode" :class="{ on: placing }" @click="personAt ? lookFromPerson() : startPlacing()"
                      :title="personAt ? 'Камера на уровне глаз в этой точке' : 'Поставьте человечка на пол, затем смотрите его глазами'">
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="6" r="3" /><path d="M7 21v-6a5 5 0 0 1 10 0v6" /></svg>
                <span>{{ personAt ? 'Глазами' : 'Человечек' }}</span>
              </button>
              <span class="sep" aria-hidden="true" />
              <button class="mode icon" :aria-pressed="fullWalls" :title="fullWalls ? 'Срезать стены' : 'Стены в полный рост'" @click="fullWalls = !fullWalls">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V10l8-5 8 5v10" /><path v-if="!fullWalls" d="M3 13h18" stroke-dasharray="2 2.5" /></svg>
                <span class="sr-only">{{ fullWalls ? 'Срезать стены' : 'Стены в полный рост' }}</span>
              </button>
              <button class="mode icon" title="Собрать заново" @click="maq?.replay()">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v4h-4" /></svg>
                <span class="sr-only">Собрать заново</span>
              </button>
            </div>
            <CommandBar class="cmdbar" :execute="executeCommand" />
          </template>
          <WalkHud v-else-if="hud" v-bind="hud" :touch="touch"
                   @exit="exitMode" @resume="maq?.lockWalk()" @go="goFromLook"
                   @jump="maq?.jump()" @place="slot => maq?.placeNew(slot)"
                   @grab="maq?.grab()" @rotate="maq?.rotateHeld()" @joy="(x, y) => maq?.setJoystick(x, y)" />
          <MiniMap v-if="pose && (hud?.mode === 'walk' || hud?.mode === 'look')"
                   :apt="st.apt" :variant="variant" :plan="plans[variant]" :pose="pose"
                   :locked="hud.mode === 'walk' && hud.locked && !touch" @visit="visitRoom" />
        </template>

        <template v-else>
          <div class="twin" :class="{ stacked: wide }">
            <figure v-for="v in (['base', 'remodel'] as const)" :key="v" :class="{ on: variant === v }" @click="setVariant(v)">
              <figcaption>
                <b>{{ v === 'base' ? 'Без ремонта' : 'С перепланировкой' }}</b>
                <span v-if="st.reports[v] && st.apt.wishes.length">
                  пожелания {{ st.reports[v]!.wishes.filter(w => w.met).length }} из {{ st.apt.wishes.length }}
                </span>
                <span v-if="st.reports[v] && !st.reports[v]!.valid" class="chip chip--bad">нарушения</span>
              </figcaption>
              <p v-if="!plans[v] && st.current" class="reason">{{ (st.current?.[v] as { reason?: string })?.reason }}</p>
              <PlanSvg :apt="st.apt" :plan="plans[v]" :variant="v" :colors="colors"
                       :highlights="v === variant ? highlights : (st.reports[v]?.violations.flatMap(x => x.items) ?? [])"
                       :selected="sel" @move="p => onMovePlan(v, p)" @select="id => { selectItem(id); setVariant(v) }" />
            </figure>
          </div>
          <p class="hint2">
            <span class="lg"><i class="sw bearing" />несущая</span>
            <span class="lg"><i class="sw" />перегородка</span>
            <span class="lg"><i class="sw added" />новая</span>
            <span class="lg"><i class="sw removed" />убрать</span>
            <span class="lg"><i class="sw glass" />окно</span>
            <span class="tip">Один масштаб. Тяните мебель, стрелки — 10 см, R — поворот</span>
          </p>
        </template>
      </div>
    </main>

    <ItemCard v-if="cardOpen && st && selectedItem && !hud" :key="sel" :item="selectedItem" :position="cardPosition"
              :color="colors[sel]" :checking="st.checking[variant]" :error="st.checkError[variant]"
              :violations="st.reports[variant]?.violations ?? []"
              @color="colors[sel] = $event" @replace="replaceItem" @rotate="rotateSelected" @close="closeCard" />

    <Inspector v-if="st" class="insp" :st="st" :variant="variant" :selected="sel"
               @variant="setVariant" @select="id => (sel = id)" />

    <ShareDialog v-if="share && st" :st="st" :variant="variant" :shot="share.shot" @close="share = null" />
  </div>
</template>

<style scoped>
.ws {
  display: grid; height: 100svh; gap: 12px; padding: 10px 12px 12px;
  grid-template-columns: 250px minmax(0, 1fr) 380px;
  grid-template-rows: auto minmax(0, 1fr);
  grid-template-areas: 'top top top' 'rail stage insp';
}
.top { grid-area: top; display: flex; align-items: center; gap: 18px; min-height: 44px; }
.logo { font: 700 18px var(--font-display); letter-spacing: -0.03em; border: 0; background: none; cursor: pointer; padding: 0 4px; }
.batch { display: flex; align-items: center; gap: 12px; flex: 1; min-width: 0; }
.bname { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 260px; }
.progress { display: flex; gap: 3px; flex: 0 1 260px; }
.progress span { flex: 1; height: 6px; border-radius: 3px; background: var(--line); transition: background .3s; }
.progress .seg-done { background: var(--ok); }
.progress .seg-error { background: var(--signal); }
.progress .seg-solving { background: var(--cobalt); animation: blink 1s ease-in-out infinite; }
@keyframes blink { 50% { opacity: .4; } }
.pcount { font-size: 13px; color: var(--ink-2); white-space: nowrap; }
.acts { display: flex; gap: 8px; }

.rail { grid-area: rail; }
.stage { grid-area: stage; display: flex; flex-direction: column; min-height: 0; min-width: 0; }
.insp { grid-area: insp; }

.toolbar { display: flex; justify-content: space-between; align-items: end; gap: 12px; flex-wrap: wrap; padding: 2px 2px 10px; }
.title h1 { font-size: clamp(20px, 2.2vw, 30px); line-height: 1.05; }
.facts { font-size: 13px; color: var(--ink-2); }
.tools { display: flex; gap: 8px; flex-wrap: wrap; }

.canvas { position: relative; flex: 1; min-height: 0; border-radius: var(--r-l); overflow: hidden;
  background: radial-gradient(120% 90% at 50% 30%, #f5f6f2 0%, var(--paper-2) 100%); }
.canvas.\32 d { background: var(--board); box-shadow: var(--shadow); overflow: auto; }
.compare { background: var(--board); box-shadow: var(--shadow); }
.drawing, .compare .maquette { position: absolute; inset: 0; }
.drawing { cursor: grab; touch-action: none; user-select: none; overflow: hidden; }
.drawing:active { cursor: grabbing; }
.drawing :deep(.item) { cursor: pointer; }
.compare .maquette { pointer-events: none; background: radial-gradient(ellipse at top, var(--paper), var(--paper-2)); }
.divider { position: absolute; top: 0; bottom: 0; transform: translateX(-50%); width: 14px;
  padding: 0; border: 0; background: transparent; cursor: ew-resize; touch-action: none; display: grid; place-content: center; }
.divider::before { content: ''; position: absolute; inset: 0 6px; background: var(--cobalt); }
.divider svg { position: relative; width: 42px; border-radius: 50%; background: var(--cobalt); box-shadow: var(--shadow);
  fill: none; stroke: var(--board); stroke-width: 2.5; stroke-linejoin: round; stroke-linecap: round; }
.divider:focus-visible svg { outline: 2px solid var(--ink); outline-offset: 3px; }
.reset { position: absolute; right: 14px; bottom: 14px; background: var(--board); box-shadow: var(--shadow); }

.live { position: absolute; top: 14px; left: 14px; font-size: 13px; padding: 6px 12px; }
.spin { width: 12px; height: 12px; border-radius: 50%; border: 2px solid var(--cobalt-soft); border-top-color: var(--cobalt); animation: spin .8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.errbox { position: absolute; top: 52px; left: 14px; right: 200px; padding: 12px 14px; border-radius: var(--r-m); background: var(--signal-soft); color: #8e2414; font-size: 14px; }

.dock {
  position: absolute; top: 14px; right: 14px; display: flex; align-items: center; gap: 2px; padding: 4px;
  border-radius: 999px; background: rgb(251 251 248 / .92); box-shadow: var(--shadow); backdrop-filter: blur(8px);
}
.mode {
  display: inline-flex; align-items: center; gap: 6px; border: 0; border-radius: 999px; padding: 7px 12px 7px 9px;
  background: transparent; font-weight: 600; font-size: 13px; cursor: pointer; color: var(--ink);
}
.mode svg { width: 19px; height: 19px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.mode:hover, .mode.on { background: var(--ink); color: var(--board); }
.mode.icon { padding: 7px; }
.mode.icon[aria-pressed='true'] { background: var(--paper-2); }
.sep { width: 1px; height: 20px; background: var(--line); margin: 0 4px; }
.rooms { position: absolute; top: 14px; left: 14px; display: flex; flex-wrap: wrap; gap: 6px; max-width: 50%; }
.rooms .chip { border: 0; cursor: pointer; background: rgb(251 251 248 / .85); }
.rooms .chip:hover { background: var(--ink); color: var(--board); }
.cmdbar { position: absolute; left: 50%; bottom: 14px; transform: translateX(-50%); width: min(640px, calc(100% - 28px)); }

.twin { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; padding: 14px; min-height: 100%; }
.twin.stacked { grid-template-columns: 1fr; }
.twin.stacked figure { min-height: 300px; }
.twin figure { margin: 0; display: flex; flex-direction: column; gap: 6px; padding: 10px; border-radius: var(--r-m); border: 1.5px solid transparent; cursor: pointer; min-height: 320px; }
.twin figure.on { border-color: var(--cobalt); background: #fdfdfb; }
.twin figcaption { display: flex; align-items: center; gap: 10px; font-size: 13.5px; flex-wrap: wrap; }
.twin figcaption b { font: 600 14px var(--font-display); }
.twin :deep(svg.plan) { flex: 1; min-height: 0; }
.reason { color: var(--signal); margin: 0; font-size: 14px; }
.hint2 { position: sticky; bottom: 0; margin: 0; padding: 8px 14px; font-size: 12px; color: var(--ink-2); background: var(--board); display: flex; flex-wrap: wrap; gap: 4px 14px; align-items: center; }
.tip { margin-left: auto; color: var(--ink-3); }
.sw { display: inline-block; width: 16px; height: 4px; background: var(--ink); vertical-align: middle; margin-right: 6px; border-radius: 2px; }
.sw.bearing { height: 7px; background: repeating-linear-gradient(45deg, #3b4146 0 3px, #8a9298 3px 5px); }
.sw.added { background: var(--cobalt); height: 5px; }
.sw.removed { background: repeating-linear-gradient(90deg, var(--signal) 0 5px, transparent 5px 8px); }
.sw.glass { background: var(--glass); }

@media (max-width: 1100px) {
  .ws {
    height: auto; min-height: 100svh;
    grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto auto auto;
    grid-template-areas: 'top' 'rail' 'stage' 'insp';
  }
  .stage { height: 78svh; }
  .insp { max-height: none; }
  .top { flex-wrap: wrap; gap: 8px 12px; }
  .batch { order: 3; flex-basis: 100%; }
  .progress { flex: 1 1 auto; }
  .mode { justify-content: center; }
  .divider { width: 42px; }
  .divider::before { inset-inline: 20px; }
  .twin :deep(svg.plan) { touch-action: pan-y; }
  .twin :deep(.item.editable) { touch-action: none; }
}
@media (max-width: 640px) {
  .ws { padding: 8px; gap: 10px; }
  .stage { height: 82svh; }
  .twin { grid-template-columns: 1fr; }
  .canvas:not(.compare, :has(.hud)) .maquette { height: calc(100% - 64px); }
  .dock { top: auto; bottom: 122px; right: 50%; transform: translateX(50%); }
  .mode span:not(.sr-only) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .mode { padding: 8px; }
  .rooms { max-width: calc(100% - 28px); }
  .acts .btn { padding: 0 10px; }
  .tools .seg button { padding-inline: 10px; }
  .errbox { right: 14px; }
  .batch { flex-wrap: wrap; gap: 4px 10px; }
  .bname { max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
  .progress { min-width: 48px; }
}
</style>
