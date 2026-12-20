<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { shrinkImage } from '../api'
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
  interpret: [text: string, image?: string]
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

const mode = ref<'file' | 'words' | 'build'>('file')
const drawn = ref<Apartment | null>(null)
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
const imgError = ref('')
async function pickImage(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0]
  if (!f) return
  imgError.value = ''
  try {
    image.value = await shrinkImage(f)
    imageName.value = f.name
  } catch {
    imgError.value = 'Не удалось прочитать картинку. Подойдут JPEG, PNG или WebP.'
  }
}
function sendWords() {
  if (!text.value.trim() && !image.value) return
  emit('interpret', text.value.slice(0, 4000), image.value || undefined)
}
</script>

<template>
  <div class="start">
    <header v-if="hasWork" class="top">
      <button v-if="hasWork" class="btn btn--small" @click="emit('back')">Вернуться к квартирам</button>
    </header>

    <section class="hero">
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

    <section class="entry" aria-labelledby="entry-title">
      <div class="entry-head">
        <h2 id="entry-title">С чего начнём</h2>
        <div class="seg" role="tablist" aria-label="Способ задать квартиру">
          <button role="tab" :aria-selected="mode === 'file'" :aria-pressed="mode === 'file'" @click="mode = 'file'">Файл batch.json</button>
          <button role="tab" :aria-selected="mode === 'words'" :aria-pressed="mode === 'words'" @click="mode = 'words'">Словами или фото</button>
          <button role="tab" :aria-selected="mode === 'build'" :aria-pressed="mode === 'build'" @click="mode = 'build'">Конструктор</button>
        </div>
      </div>

      <p v-if="props.error" class="error" role="alert">{{ props.error }}</p>
      <p v-if="props.busy" class="busy" role="status"><span class="spinner" />{{ props.phase || 'Строим квартиру' }}</p>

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

      <div v-else-if="mode === 'words'" class="panel words">
        <label class="field" for="describe">Опишите квартиру: размеры, где вход и окна, какая мебель нужна и что для вас важно</label>
        <div class="wordbox">
          <textarea id="describe" v-model="text" class="input" rows="5" maxlength="4000" />
          <VoiceButton @text="t => (text = t)" />
        </div>
        <div class="photo">
          <label class="btn btn--small">
            <input type="file" accept="image/jpeg,image/png,image/webp" class="sr-only" @change="pickImage" />
            {{ image ? 'Заменить фото плана' : 'Добавить фото или чертёж' }}
          </label>
          <img v-if="image" :src="image" alt="" class="thumb" />
          <span v-if="imageName" class="hint">{{ imageName }} — уменьшено в браузере</span>
          <button v-if="image" class="btn btn--small btn--quiet" @click="image = ''; imageName = ''">Убрать</button>
          <span v-if="imgError" class="error">{{ imgError }}</span>
        </div>
        <p class="hint">По фото без обмеров геометрия ориентировочная: проверьте размеры, прежде чем решать, что сносить.</p>
        <button class="btn btn--primary" :disabled="busy || (!text.trim() && !image)" @click="sendWords">Построить квартиру</button>
      </div>

      <div v-else class="panel">
        <PlanDrawer v-if="!drawn" @done="a => (drawn = a)" />
        <PlanBuilder v-else :busy="busy" :geometry="drawn" @back="drawn = null"
                     @solve="a => emit('solve', a)" @generate="i => emit('generate', i)" />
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

.words { display: grid; gap: 14px; max-width: 760px; }
.wordbox { display: flex; gap: 10px; align-items: start; }
.wordbox textarea { resize: vertical; font-size: 16px; line-height: 1.5; }
.photo { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.thumb { width: 56px; height: 56px; object-fit: cover; border-radius: var(--r-s); }
.hint { color: var(--ink-2); font-size: 13px; margin: 0; }
.words > .btn { justify-self: start; }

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
