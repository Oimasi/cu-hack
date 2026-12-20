<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { bbox, snap } from '../../geometry'
import {
  draftRooms, entrySide, finishDraft, MAX_SIDE, movePartition, rebuildPlan, roomWalls, templateSize,
  toggleFixture, wallPositions, type Dimensions, type Draft, type Fixture, type Shape,
} from '../../drawer'
import type { Apartment, Pt, Seg } from '../../types'
import PlanPreview from './PlanPreview.vue'
import WizardTour from './WizardTour.vue'

const props = defineProps<{ name: string; touring: boolean }>()
const emit = defineEmits<{ done: [apt: Apartment]; endTour: [] }>()
const draft = defineModel<Draft>({ required: true })
const step = defineModel<number>('step', { required: true })
const stages = ['Форма', 'Комнаты', 'Окна и дверь', 'Проверка']
const templates = [
  ['rectangle', 'Прямоугольник', 'M4 4H60V44H4Z'],
  ['corner', 'Г-образная', 'M4 4H60V24H32V44H4Z'],
  ['niche', 'С нишей', 'M4 4H60V44H42V24H22V44H4Z'],
] as const
const wizard = ref<HTMLElement>()
const heading = ref<HTMLElement>()
const selected = ref(0)
const fixture = ref<Fixture>('window')
const notice = ref('')
const tourStep = ref(0)
const current = computed(() => props.touring ? tourStep.value : step.value)
const size = computed(() => templateSize(draft.value.outline))
const box = computed(() => bbox(draft.value.outline))
const rooms = computed(() => draftRooms(draft.value).rooms)
const selectedWall = computed(() => draft.value.walls[selected.value])
const movable = computed(() => {
  if (!size.value) return false
  const walls = draft.value.walls
  const generated = roomWalls(size.value, walls.length + 1, wallPositions(walls))
  return generated.length === walls.length && walls.every(({ line }, i) => line.every((n, j) => n === generated[i].line[j]))
})
const result = computed(() => finishDraft(draft.value, props.name.trim() || 'Моя квартира'))
const meters = (n: number) => (n / 100).toLocaleString('ru-RU')
const summary = computed(() => {
  const n = rooms.value.length, m = draft.value.windows.length
  const form = new Intl.PluralRules('ru').select(m)
  const windows = m === 0 ? 'без окон' : m + (form === 'one' ? ' окно' : form === 'few' ? ' окна' : ' окон')
  const side = entrySide(draft.value)
  return `Квартира ${meters(box.value.w)} × ${meters(box.value.h)} м, ${n} ${n === 1 ? 'комната' : 'комнаты'}, ${windows}${side ? ', вход ' + side : ''}`
})

const minWidth = { rectangle: 200, corner: 280, niche: 440 }
const minDepth = { rectangle: 200, corner: 360, niche: 360 }
type Key = Exclude<keyof Dimensions, 'shape'>
type Field = [Key, string, number, number]
const fields = computed<Field[]>(() => {
  const s = size.value
  if (!s) return []
  const result: Field[] = [['width', 'Ширина', minWidth[s.shape], MAX_SIDE], ['depth', 'Длина', minDepth[s.shape], MAX_SIDE]]
  if (s.shape !== 'rectangle') {
    result.push(['cutWidth', 'Ширина выреза', 120, s.width - (s.shape === 'corner' ? 160 : 320)],
      ['cutDepth', 'Длина выреза', 120, s.depth - 240])
  }
  return result
})
function rebuild(s: Dimensions, count: number) {
  const before = draft.value
  if (before.walls.length > 3) {
    notice.value = 'Чтобы сохранить все перегородки, измените план в режиме «Для профи».'
    return
  }
  const next = rebuildPlan(before, s, count)
  notice.value = (before.entry && !next.entry) || before.windows.length !== next.windows.length
    ? 'Некоторые проёмы не поместились. Проверьте окна и вход на третьем шаге.' : ''
  draft.value = next
  selected.value = 0
}
function choose(shape: Shape) {
  if (shape === size.value?.shape) return
  const width = Math.max(minWidth[shape], box.value.w)
  const depth = Math.max(minDepth[shape], box.value.h)
  const cutWidth = shape === 'niche' ? Math.min(snap(width / 3), width - 320) : Math.max(120, snap(width * .4))
  const cutDepth = Math.min(snap(depth * .4), depth - 240)
  rebuild({ shape, width, depth, cutWidth, cutDepth }, rooms.value.length)
}
function resize([key, , min, max]: Field, e: Event) {
  const input = e.target as HTMLInputElement
  const s = { ...size.value! }
  const value = snap(input.valueAsNumber * 100)
  if (e.type === 'input' && (input.value === '' || value < min || value > max)) return
  if (Number.isFinite(value)) s[key] = Math.min(max, Math.max(min, value))
  if (e.type === 'change') input.value = String(s[key] / 100)
  if (s[key] === size.value![key]) return
  if (s.shape !== 'rectangle') {
    s.cutWidth = Math.min(s.cutWidth, s.width - (s.shape === 'corner' ? 160 : 320))
    s.cutDepth = Math.min(s.cutDepth, s.depth - 240)
  }
  rebuild(s, rooms.value.length)
}
function move(index: number, value: number) {
  if (!size.value || !movable.value) return
  const next = movePartition(draft.value, size.value, index, value)
  notice.value = next ? '' : 'Оставьте место для прохода, окон и входа.'
  if (next) draft.value = next
}
function place(line: Seg, point: Pt) {
  const next = toggleFixture(draft.value, fixture.value, line, point)
  notice.value = next ? '' : 'Здесь мало места. Попробуйте другую стену.'
  if (next) draft.value = next
}
async function go(index: number) {
  step.value = index
  notice.value = ''
  await nextTick()
  heading.value?.focus({ preventScroll: true })
  wizard.value?.scrollIntoView({ block: 'nearest' })
}
watch(() => props.touring, () => { tourStep.value = 0 })
function finish() {
  if ('apt' in result.value) emit('done', result.value.apt)
}
</script>

<template>
  <section ref="wizard" class="wizard">
    <nav aria-label="Шаги конструктора">
      <button v-for="(stage, i) in stages" :key="stage" :aria-current="current === i ? 'step' : undefined"
              :class="{ past: current > i }" @click="go(i)">
        <span>{{ i + 1 }}</span>{{ stage }}
      </button>
    </nav>
    <div class="workspace">
      <div class="controls">
        <h3 ref="heading" tabindex="-1">{{ ['Какая форма?', 'Сколько комнат?', 'Окна и дверь', 'Всё верно?'][current] }}</h3>
        <template v-if="current === 0">
          <div class="choices" data-tour role="group" aria-label="Форма">
            <button v-for="[id, label, icon] in templates" :key="id" :aria-pressed="size?.shape === id" @click="choose(id)">
              <svg width="60" height="46" viewBox="0 0 64 48" aria-hidden="true">
                <path :d="icon" stroke="currentColor" fill="currentColor" fill-opacity=".1" stroke-width="3" stroke-linejoin="round"/>
              </svg>{{ label }}
            </button>
          </div>
          <div v-if="size" class="sizes">
            <div v-for="field in fields" :key="field[0]" class="dimension">
              <span>{{ field[1] }}</span>
              <input type="range" :aria-label="field[1]" :min="field[2] / 100" :max="field[3] / 100" step="0.1"
                     :value="size[field[0]] / 100" @input="resize(field, $event)"/>
              <label><input class="input" type="number" inputmode="decimal" :aria-label="field[1] + ', м'"
                            :min="field[2] / 100" :max="field[3] / 100" step="0.1" :value="size[field[0]] / 100"
                            @input="resize(field, $event)" @change="resize(field, $event)" @keydown.enter="($event.target as HTMLInputElement).blur()"/> м</label>
            </div>
          </div>
          <p v-else>У вас свой контур. Его можно изменить в режиме «Для профи» или заменить шаблоном.</p>
        </template>
        <template v-if="current === 1">
          <div class="choices counts" data-tour role="group" aria-label="Сколько комнат?">
            <button v-for="n in 4" :key="n" :aria-pressed="rooms.length === n" :disabled="!size"
                    @click="size && (rooms.length !== n || !movable) && rebuild(size, n)">{{ n }}</button>
          </div>
          <p v-if="!movable">У вас свой план. Перегородки можно изменить в режиме «Для профи».</p>
          <p v-else-if="selectedWall">Потяните за стену или двигайте её стрелками. Проём появится сам.</p>
          <label v-if="selectedWall" class="bearing">
            <input v-model="selectedWall.load_bearing" type="checkbox" role="switch"/> Несущая стена
          </label>
        </template>
        <template v-if="current === 2">
          <div class="seg fixtures" data-tour role="group" aria-label="Что добавить">
            <button :aria-pressed="fixture === 'window'" @click="fixture = 'window'; notice = ''">Окно · 1,4 м</button>
            <button :aria-pressed="fixture === 'entry'" @click="fixture = 'entry'; notice = ''">Вход</button>
          </div>
          <p>Нажмите на стену, ещё раз — убрать.</p>
          <div class="status" aria-live="polite">
            <span class="chip" :class="{ 'chip--live': draft.windows.length }">Окон {{ draft.windows.length }}</span>
            <span class="chip" :class="{ 'chip--ok': draft.entry }">{{ draft.entry ? 'Вход ' + entrySide(draft) : 'Входа пока нет' }}</span>
          </div>
        </template>
        <template v-if="current === 3">
          <div data-tour class="review">
            <strong>{{ summary }}</strong>
            <div v-for="(room, i) in rooms" :key="room.id" class="row">
              Комната {{ i + 1 }} <b>{{ room.area.toLocaleString('ru-RU') }} м²</b>
            </div>
          </div>
          <div v-if="'error' in result" class="warning" role="alert">
            <template v-if="!draft.entry">
              Добавьте входную дверь — без неё нельзя проверить проходы.
              <button class="btn" @click="fixture = 'entry'; go(2)">Добавить вход</button>
            </template>
            <template v-else>
              {{ result.error }}
              <button class="btn" @click="go(1)">К комнатам</button>
            </template>
          </div>
        </template>
        <p v-if="notice" role="status">{{ notice }}</p>
      </div>
      <PlanPreview class="preview" :draft="draft" :rooms="rooms" :step="current" :selected="selected"
                   :fixture="fixture" :movable="movable" @select="selected = $event" @move="move" @place="place" />
      <footer>
        <button class="btn" :disabled="current === 0" @click="go(current - 1)">Назад</button>
        <button v-if="current < 3" class="btn btn--primary" @click="go(current + 1)">Далее <span aria-hidden="true">→</span></button>
        <button v-else class="btn btn--primary" :disabled="'error' in result" @click="finish">Готово — к мебели</button>
      </footer>
    </div>
    <WizardTour v-if="touring && wizard" v-model="tourStep" :root="wizard" @close="emit('endTour')" />
  </section>
</template>

<style scoped>
.wizard { display: flex; flex-direction: column; gap: 18px; }
.standalone .wizard { min-height: calc(100dvh - 132px - var(--offer-height, 0px)); }
nav { display: flex; justify-content: center; gap: clamp(10px, 4cqw, 64px); }
nav button { display: flex; align-items: center; gap: 9px; cursor: pointer; border: none; background: none; color: var(--ink-2); padding: 0; font-weight: 550; }
nav span { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 50%; background: var(--paper-2); }
nav [aria-current] { color: var(--cobalt); }
nav [aria-current] span { background: var(--cobalt); color: var(--board); }
nav .past span { background: var(--cobalt-soft); color: var(--cobalt); }
.workspace { flex: 1; display: grid; gap: 16px 22px; grid-template-columns: minmax(0, 1fr) clamp(410px, 34cqw, 500px); grid-template-rows: 1fr auto; }
.preview { grid-column: 1; grid-row: 1 / 3; min-height: 440px; }
.controls { display: flex; flex-direction: column; gap: 22px; background: var(--board); border-radius: var(--r-l); padding: clamp(18px, 2cqw, 32px); }
h3 { font-size: clamp(18px, 2cqw, 25px); outline: none; }
p { margin: 0; color: var(--ink-2); }
.choices { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.choices button { border: 1.5px solid var(--line); border-radius: var(--r-m); background: var(--board); color: var(--ink); display: grid; align-content: center; justify-items: center; gap: 12px; min-width: 0; padding: 16px 0; font-weight: 600; font-size: 13px; cursor: pointer; }
.choices button:hover { border-color: var(--cobalt); }
.choices button[aria-pressed=true] { background: var(--cobalt-soft); color: var(--cobalt); border-color: var(--cobalt); box-shadow: inset 0 0 0 1px var(--cobalt); }
.counts { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.counts button { font: 500 23px var(--font-display); }
.sizes { display: grid; gap: 10px; }
.dimension { display: grid; grid-template-columns: 1fr auto; gap: 0 12px; align-items: center; font-weight: 550; }
.dimension label { display: flex; gap: 6px; align-items: center; grid-area: 1 / 2 / 3; }
.dimension .input { width: 78px; font-size: 16px; }
input[type=range] { width: 100%; margin: 0; height: 44px; cursor: pointer; accent-color: var(--cobalt); }
.bearing { display: flex; align-items: center; gap: 9px; min-height: 44px; cursor: pointer; }
.bearing input { margin: 0; width: 22px; height: 22px; accent-color: var(--cobalt); }
.fixtures button { flex: 1; font-size: 15px; }
.status { display: flex; gap: 8px; }
.review { display: grid; gap: 10px; }
.review strong { font-size: 18px; font-weight: 550; margin-bottom: 6px; }
.row { display: flex; justify-content: space-between; border-top: 1px solid var(--line); padding-top: 10px; }
.warning { display: grid; justify-items: start; gap: 10px; background: var(--signal-soft); padding: 14px; border-radius: var(--r-m); }
footer { display: grid; grid-template-columns: 1fr 1.8fr; gap: 10px; }
footer .btn { height: 54px; font-size: 16px; padding: 0 8px; }
@container (max-width: 820px) {
  .wizard { gap: 10px; }
  nav { justify-content: space-between; gap: 0; }
  nav button { flex-direction: column; gap: 3px; font-size: 12px; }
  nav span { width: 24px; height: 24px; }
  .workspace { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto 1fr auto; gap: 10px; }
  .controls { grid-row: 1; padding: 14px; gap: 12px; }
  .preview { grid-row: 2; min-height: 220px; }
  .workspace:has(.sizes) .preview { min-height: 170px; }
  .choices { gap: 5px; }
  .choices button { font-size: clamp(10px, 3.1cqw, 13px); gap: 6px; padding: 9px 0; }
  .choices svg { width: 46px; height: 34px; }
  .counts button { font-size: 20px; }
  .dimension { grid-template-columns: 32% 1fr auto; gap: 8px; font-size: 13px; }
  .dimension label { grid-area: auto; }
  .dimension .input { width: 62px; padding-inline: 6px; }
  .sizes { gap: 4px; }
  footer { position: sticky; bottom: 0; padding-block: 4px max(4px, env(safe-area-inset-bottom)); background: var(--paper); }
  footer .btn { height: 48px; font-size: 15px; }
  .review strong { font-size: 16px; }
  .review, .warning { gap: 6px; }
  .row { padding-top: 6px; }
  .controls p { font-size: 13px; }
}
@media (max-height: 785px) {
  @container (max-width: 820px) {
    .controls { padding: 10px; gap: 7px; }
    .workspace, .wizard { gap: 6px; }
    .choices button { padding-block: 6px; }
    .sizes { gap: 2px; }
    .review { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 10px; }
    .review strong { grid-column: span 2; }
    .row { font-size: 13px; }
  }
}
</style>
