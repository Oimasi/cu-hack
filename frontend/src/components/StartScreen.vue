<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { clarify, shrinkImage, type Answer, type Question } from '../api'
import demoBatch from '../../../docs/Metrazh_Start_Data/demo.json'
import demoResults from '../../../docs/Metrazh_Start_Data/demo_results.json'
import starter from '../../../docs/Metrazh_Start_Data/batch.json'
import type { Apartment, Batch, Plan } from '../types'
import Maquette from './Maquette.vue'
import PlanBuilder from './PlanBuilder.vue'
import PlanDrawer from './PlanDrawer.vue'
import VoiceButton from './VoiceButton.vue'

const props = defineProps<{ busy: boolean; phase: string; error: string; hasWork: boolean }>()
const emit = defineEmits<{
  batch: [b: Batch | string, name: string]
  interpret: [text: string, image: string | undefined, answers: Answer[]]
  clearError: []
  solve: [apt: Apartment]
  generate: [items: { name: string; size: [number, number]; count: number; required: boolean }[]]
  back: []
}>()

// Иллюстрация — пример ответа организаторов из стартового архива, подписан как пример.
const heroApt = (demoBatch as unknown as Batch).apartments[0]
const heroRes = (demoResults as unknown as { results: { base: Plan; remodel: Plan }[] }).results[0]
const heroVariant = ref<'base' | 'remodel'>('base')
let flip = 0
const heroTimer = window.setInterval(() => { heroVariant.value = ++flip % 2 ? 'remodel' : 'base' }, 4200)
onBeforeUnmount(() => clearInterval(heroTimer))

const standalone = location.hash === '#builder'
const embedded = standalone && window.parent !== window
function closeBuilder() {
  window.parent.postMessage({ type: 'metrazh:close' }, location.origin)
}
function solve(a: Apartment) {
  if (!embedded) return emit('solve', a)
  window.parent.postMessage({ type: 'metrazh:solve', apartment: JSON.parse(JSON.stringify(a)) }, location.origin)
}
const mode = ref<'file' | 'words' | 'build'>(standalone ? 'build' : 'file')
const drawn = ref<Apartment | null>(null)
const choosing = ref(false)
function showStep(plan?: Apartment) {
  if (plan) drawn.value = plan
  choosing.value = !!plan
  if (standalone) window.scrollTo(0, 0)
}
const drag = ref(false)
const fileInput = ref<HTMLInputElement>()

async function readFile(f: File | undefined) {
  if (!f) return
  emit('batch', await f.text(), f.name)
}
function drop(e: DragEvent) {
  drag.value = false
  readFile(e.dataTransfer?.files?.[0])
}

const text = ref('Студия 6 на 4,5 метра, вход снизу посередине, два окна сверху. Кровать, письменный стол у окна, шкаф и кресло. Хочу, чтобы стол был отдельно от кровати.')
const image = ref('')
const imageName = ref('')
const wordsError = ref('')
const shrinking = ref(false)
const pending = ref<AbortController>()
const locked = computed(() => props.busy || shrinking.value || !!pending.value)
const steps = ref<(Question & { answer: string; custom: string })[]>([])
const index = ref(-1)
const current = computed(() => steps.value[index.value])
const heading = ref<HTMLElement>()
const description = ref<HTMLTextAreaElement>()
const unknownAnswer = 'Не знаю, выбери сама'

function clearError() {
  wordsError.value = ''
  if (props.error) emit('clearError')
}

watch([text, image], () => {
  steps.value = []
  index.value = -1
  clearError()
})
watch(index, () => {
  if (mode.value === 'words') (heading.value ?? description.value)?.focus()
}, { flush: 'post' })
watch(mode, () => {
  pending.value?.abort()
  clearError()
})

async function setImage(f: File) {
  if (locked.value) return
  clearError()
  shrinking.value = true
  try {
    image.value = await shrinkImage(f)
    imageName.value = f.name
  } catch {
    wordsError.value = 'Не удалось прочитать картинку. Подойдут JPEG, PNG или WebP.'
  } finally {
    shrinking.value = false
  }
}
function pickImage(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) setImage(file)
  input.value = ''
}
function pasteImage(e: ClipboardEvent) {
  if (mode.value !== 'words' || locked.value || !e.clipboardData) return
  const file = Array.from(e.clipboardData.files).find(f => f.type.startsWith('image/'))
  if (!file) return
  e.preventDefault()
  setImage(file)
}

function build() {
  const answers = steps.value.map(({ id, question, answer }) => ({ id, question, answer }))
  emit('interpret', text.value.slice(0, 4000), image.value || undefined, answers)
}
async function sendWords() {
  if (locked.value || (!text.value.trim() && !image.value)) return
  clearError()
  if (steps.value.length) {
    index.value = 0
    return
  }
  const request = new AbortController()
  pending.value = request
  try {
    const questions = await clarify(text.value.slice(0, 4000), image.value || undefined, request.signal)
    if (request.signal.aborted) return
    if (!questions.length) return build()
    steps.value = questions.map(q => ({ ...q, answer: '', custom: '' }))
    index.value = 0
  } catch (e) {
    if (!request.signal.aborted) wordsError.value = (e as Error).message
  } finally {
    pending.value = undefined
  }
}
function choose(option?: string) {
  const step = current.value
  if (!step || locked.value) return
  const answer = option ?? step.custom.trim()
  if (!answer) return
  clearError()
  step.answer = answer
  if (option) step.custom = ''
  if (index.value + 1 < steps.value.length) index.value++
  else build()
}
function back() {
  clearError()
  index.value--
}
function escape(e: KeyboardEvent) {
  if (embedded && e.key === 'Escape' && !e.isComposing) return closeBuilder()
  if (e.key !== 'Escape' || e.isComposing || mode.value !== 'words') return
  if (pending.value) pending.value.abort()
  else if (current.value && !locked.value) back()
}
onMounted(() => {
  window.addEventListener('paste', pasteImage)
  window.addEventListener('keydown', escape)
})
onBeforeUnmount(() => {
  pending.value?.abort()
  window.removeEventListener('paste', pasteImage)
  window.removeEventListener('keydown', escape)
})
</script>

<template>
  <div class="start" :class="{ standalone }">
    <header v-if="standalone || hasWork" class="top">
      <button v-if="embedded" class="btn btn--small" @click="closeBuilder">× Закрыть</button>
      <a v-else-if="standalone" href="/" class="btn btn--small">← На главную</a>
      <h2 v-if="standalone && !embedded" id="entry-title">{{ choosing ? 'Выбор мебели' : 'План квартиры' }}</h2>
      <button v-if="hasWork" class="btn btn--small" @click="emit('back')">Вернуться к квартирам</button>
    </header>

    <section v-if="!standalone" class="hero">
      <div class="copy">
        <h1>Метраж</h1>
        <p class="lede">
          Покажите квартиру — расставим мебель без ремонта и подскажем, какую перегородку передвинуть, чтобы сбылось остальное.
        </p>
        <ol class="path">
          <li><span><b>Задайте план</b> файлом, словами или в конструкторе</span></li>
          <li><span><b>Сравните</b> два варианта в одном масштабе</span></li>
          <li><span><b>Пройдитесь</b> по квартире и переставьте мебель</span></li>
          <li><span><b>Поделитесь</b> снимком, ссылкой или results.json</span></li>
        </ol>
      </div>
      <figure class="stage">
        <Maquette :apt="heroApt" :plans="{ base: heroRes.base, remodel: heroRes.remodel }" :variant="heroVariant"
                  :editable="false" auto-rotate />
        <figcaption>
          Пример из стартового набора: студия A01.
          <b>{{ heroVariant === 'base' ? 'Без ремонта — 1 из 2 пожеланий' : 'С перегородкой — 2 из 2' }}</b>
        </figcaption>
      </figure>
    </section>

    <section class="entry" :aria-labelledby="embedded ? undefined : 'entry-title'">
      <div v-if="!standalone" class="entry-head">
        <h2 id="entry-title">С чего начнём</h2>
        <div class="seg" role="tablist" aria-label="Способ задать квартиру">
          <button role="tab" :aria-selected="mode === 'file'" :aria-pressed="mode === 'file'" @click="mode = 'file'">Файл batch.json</button>
          <button role="tab" :aria-selected="mode === 'words'" :aria-pressed="mode === 'words'" @click="mode = 'words'">Словами или фото</button>
          <button role="tab" :aria-selected="mode === 'build'" :aria-pressed="mode === 'build'" @click="mode = 'build'">Конструктор</button>
        </div>
      </div>

      <p v-if="props.error || (mode === 'words' && wordsError)" class="error" role="alert">{{ props.error || wordsError }}</p>
      <p v-if="props.busy" class="busy" role="status"><span class="spinner" />{{ props.phase || 'Строим квартиру' }}</p>
      <p v-else-if="mode === 'words' && (pending || shrinking)" class="busy" role="status">
        <span class="spinner" />{{ pending ? 'Уточняем детали' : 'Уменьшаем фото' }}
      </p>

      <div v-if="mode === 'file'" class="panel file">
        <label class="drop" :class="{ drag }" @dragover.prevent="drag = true" @dragleave="drag = false" @drop.prevent="drop">
          <input ref="fileInput" type="file" accept=".json,application/json" class="sr-only" @change="readFile(($event.target as HTMLInputElement).files?.[0])" />
          <svg viewBox="0 0 48 48" width="44" height="44" aria-hidden="true"><path d="M8 40V8h20l12 12v20z M28 8v12h12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round" /><path d="M24 36V24m-5 5 5-5 5 5" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" /></svg>
          <span class="drop-title">Перетащите batch.json сюда</span>
          <span class="drop-sub">или нажмите, чтобы выбрать. До 10 квартир, каждая считается отдельно — ошибка одной не остановит остальные.</span>
        </label>
        <div class="starter">
          <p>Нет файла под рукой? Откройте шесть квартир из стартового набора организаторов.</p>
          <button class="btn" :disabled="busy" @click="emit('batch', starter as unknown as Batch, 'batch.json — стартовый набор')">Открыть стартовый набор</button>
        </div>
      </div>

      <form v-else-if="mode === 'words' && current" :key="current.id" class="panel words question"
            aria-labelledby="question-title" @submit.prevent="choose()">
        <div class="question-head">
          <button type="button" class="btn btn--small btn--quiet" :disabled="locked" @click="back">Назад</button>
          <span class="chip chip--live">{{ index + 1 }} из {{ steps.length }}</span>
        </div>
        <h3 id="question-title" ref="heading" tabindex="-1">{{ current.question }}</h3>
        <div class="options">
          <button v-for="(option, i) in current.options" :key="i" type="button" class="btn chip"
                  :class="{ 'chip--live': current.answer === option }" :aria-pressed="current.answer === option"
                  :disabled="locked" @click="choose(option)">{{ option }}</button>
        </div>
        <div class="custom">
          <input v-model="current.custom" class="input" aria-label="Свой ответ" placeholder="Свой ответ"
                 :disabled="locked" @input="current.answer = ''" />
          <button class="btn btn--primary" :disabled="locked || !current.custom.trim()">
            {{ index + 1 === steps.length ? 'Построить' : 'Далее' }}
          </button>
        </div>
        <button type="button" class="btn btn--quiet" :aria-pressed="current.answer === unknownAnswer"
                :disabled="locked" @click="choose(unknownAnswer)">{{ unknownAnswer }}</button>
      </form>

      <div v-else-if="mode === 'words'" class="panel words">
        <label class="field" for="describe">Опишите квартиру: размеры, где вход и окна, какая мебель нужна и что для вас важно</label>
        <div class="wordbox">
          <textarea id="describe" ref="description" v-model="text" class="input" rows="5" maxlength="4000" :disabled="locked" />
          <VoiceButton v-if="!locked" @text="t => (text = t.slice(0, 4000))" />
        </div>
        <div class="photo">
          <label class="btn btn--small">
            <input type="file" accept="image/jpeg,image/png,image/webp" class="sr-only" :disabled="locked" @change="pickImage" />
            {{ image ? 'Заменить фото плана' : 'Добавить фото или чертёж' }}
          </label>
          <img v-if="image" :src="image" alt="" class="thumb" />
          <span v-if="imageName" class="hint">{{ imageName }} — уменьшено в браузере</span>
          <button v-if="image" class="btn btn--small btn--quiet" :disabled="locked" @click="image = ''; imageName = ''">Убрать</button>
        </div>
        <p class="hint">По фото без обмеров геометрия ориентировочная: проверьте размеры, прежде чем решать, что сносить.</p>
        <button class="btn btn--primary" :disabled="locked || (!text.trim() && !image)" @click="sendWords">Построить квартиру</button>
      </div>

      <div v-else class="panel">
        <PlanDrawer v-show="!choosing" @done="showStep" />
        <PlanBuilder v-if="drawn" v-show="choosing" :busy="busy" :geometry="drawn" :embedded="embedded" @back="showStep()"
                     @solve="solve" @generate="i => emit('generate', i)" />
      </div>
    </section>
  </div>
</template>

<style scoped>
.start { max-width: 1320px; margin: 0 auto; padding: 18px clamp(16px, 4vw, 44px) 80px; }
.top { display: flex; justify-content: flex-end; align-items: center; min-height: 44px; }
.logo { font: 700 18px var(--font-display); letter-spacing: -0.03em; }

.hero { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: clamp(20px, 4vw, 56px); align-items: center; min-height: min(72svh, 680px); }
h1 {
  font-size: clamp(56px, 10.5vw, 156px); line-height: .86; letter-spacing: -0.065em; font-weight: 700;
  margin-left: -0.04em;
}
.lede { font-size: clamp(17px, 1.6vw, 21px); line-height: 1.45; max-width: 30ch; margin: 22px 0 26px; color: var(--ink); }
.path { margin: 0; padding: 0; list-style: none; counter-reset: s; display: grid; gap: 8px; max-width: 40ch; }
.path li { counter-increment: s; display: grid; grid-template-columns: 30px 1fr; color: var(--ink-2); font-size: 15px; }
.path li::before { content: counter(s); font: 600 13px var(--font-display); color: var(--cobalt); padding-top: 2px; }
.path b { color: var(--ink); font-weight: 600; }

.stage { position: relative; margin: 0; height: clamp(340px, 60svh, 620px); border-radius: var(--r-l); overflow: hidden;
  background: radial-gradient(120% 90% at 50% 35%, #f6f7f3 0%, var(--paper) 70%); }
figcaption { position: absolute; left: 18px; bottom: 16px; right: 18px; font-size: 13px; color: var(--ink-2); display: flex; flex-wrap: wrap; gap: 4px 10px; }
figcaption b { color: var(--ink); font-weight: 600; }

.entry { margin-top: 28px; padding-top: 28px; border-top: 1.5px solid var(--ink); }
.entry-head { display: flex; flex-wrap: wrap; gap: 16px; align-items: center; justify-content: space-between; margin-bottom: 22px; }
h2 { font-size: clamp(24px, 3vw, 34px); }
.panel { animation: in .3s ease-out; }
.start.standalone { max-width: none; padding: 8px clamp(12px, 2vw, 32px) 12px; }
.standalone .top { justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; }
.standalone .top a { text-decoration: none; min-height: 40px; }
.standalone h2 { font-size: clamp(16px, 2vw, 24px); }
.standalone .entry { margin: 0; padding: 0; border: 0; }
.standalone .panel { animation: none; }
@media (prefers-reduced-motion: no-preference) {
  .standalone .builder { animation: in .28s ease-out; }
}
@keyframes in { from { opacity: 0; transform: translateY(6px); } }

.file { display: grid; grid-template-columns: 1.4fr 1fr; gap: 20px; }
.drop {
  display: grid; justify-items: center; text-align: center; gap: 8px; padding: 42px 24px; border-radius: var(--r-l);
  border: 2px dashed var(--ink-3); background: var(--board); cursor: pointer; transition: border-color .15s, background .15s;
}
.drop:hover, .drop.drag { border-color: var(--cobalt); background: var(--cobalt-soft); color: var(--cobalt); }
.drop:focus-within { outline: 2.5px solid var(--cobalt); outline-offset: 3px; }
.drop-title { font: 600 19px var(--font-display); }
.drop-sub { color: var(--ink-2); max-width: 44ch; font-size: 14px; }
.starter { display: grid; align-content: center; gap: 14px; padding: 24px; }
.starter p { margin: 0; color: var(--ink-2); max-width: 36ch; }
.starter .btn { justify-self: start; }

.words { display: grid; gap: 14px; max-width: 760px; overflow-wrap: anywhere; }
.wordbox { display: flex; gap: 10px; align-items: start; }
.wordbox textarea { resize: vertical; font-size: 16px; line-height: 1.5; }
.photo { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.photo label:focus-within { outline: 2.5px solid var(--cobalt); outline-offset: 2px; }
.thumb { width: 56px; height: 56px; object-fit: cover; border-radius: var(--r-s); }
.hint { color: var(--ink-2); font-size: 13px; margin: 0; }
.words > .btn { justify-self: start; }
.question { padding: clamp(16px, 3vw, 28px); background: var(--board); border-radius: var(--r-l); box-shadow: var(--shadow); }
.question-head { display: flex; justify-content: space-between; align-items: center; }
.question h3 { font-size: clamp(20px, 3vw, 28px); line-height: 1.3; }
.options, .custom { display: flex; flex-wrap: wrap; gap: 8px; }
.options .chip { border-color: transparent; font-size: 15px; padding: 8px 16px; white-space: normal; text-align: left; }
.question .btn[aria-pressed="true"] { border-color: var(--cobalt); }
.custom .input { flex: 1 1 150px; min-width: 0; font-size: 16px; }

.error { color: var(--signal); background: var(--signal-soft); padding: 10px 14px; border-radius: var(--r-m); margin: 0 0 14px; font-weight: 500; }
.busy { display: flex; gap: 10px; align-items: center; color: var(--cobalt); font-weight: 600; margin: 0 0 14px; }
.spinner { width: 16px; height: 16px; border-radius: 50%; border: 2.5px solid var(--cobalt-soft); border-top-color: var(--cobalt); animation: spin .8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

@media (max-width: 860px) {
  .hero { grid-template-columns: 1fr; min-height: 0; padding-top: 10px; }
  .stage { height: 52svh; order: -1; }
  .file { grid-template-columns: 1fr; }
  .entry-head .seg { overflow-x: auto; max-width: 100%; }
}
</style>
