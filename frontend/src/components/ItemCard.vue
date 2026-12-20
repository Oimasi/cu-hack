<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { catalogFor, shopLinks, VARIANTS } from '../catalog'
import type { Furniture, Violation } from '../types'

const props = defineProps<{
  item: Furniture
  color?: string
  position: () => { x: number; y: number } | null
  checking: boolean
  error: string
  violations: Violation[]
}>()
const emit = defineEmits<{ close: []; color: [hex: string]; replace: [size: Furniture['size']]; rotate: [] }>()
const card = ref<HTMLElement>()
const panel = ref<'sizes' | 'shop' | null>(null)
const kind = computed(() => catalogFor(props.item.name)?.kind)
const sizes = computed(() => VARIANTS.find(v => v.kind === kind.value)?.sizes ?? [])
const links = computed(() => shopLinks(props.item.name, props.item.size))
const issue = computed(() => props.violations.find(v => v.items.includes(props.item.id)) ?? props.violations.find(v => !v.items.length))
const swatches = [
  ['Лён', '#e4dccb'], ['Светлый дуб', '#d6b485'], ['Орех', '#936f53'],
  ['Шалфей', '#8c9a8a'], ['Серо-голубой', '#8394a7'], ['Графит', '#53585e'],
]
const bed = 'M3 19V6m0 10h18v3M3 10h5a2 2 0 0 1 2 2v1H3m8 0V9h7a3 3 0 0 1 3 3v4'
const desk = 'M2 8h20v3H2zM4 11v9m16-9v9m0-5h-7v-4'
const drawers = 'M4 5h16v14H4zM4 12h16m-9-4h2m-2 7h2M6 19v2m12-2v2'
const icons: Record<string, string> = {
  bed, single: bed, desk, long: desk, dining: desk, dresser: drawers, nightstand: drawers,
  wardrobe: 'M5 3h14v18H5zM12 3v18m-3-10v2m6-2v2',
  sofa: 'M5 10V8q0-3 3-3h8q3 0 3 3v2M3 18v-6a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v6H3zm2 0v2m14-2v2',
  armchair: 'M7 10V7q0-3 3-3h4q3 0 3 3v3M5 18v-6a2 2 0 0 1 4 0v2h6v-2a2 2 0 0 1 4 0v6H5zm2 0v2m10-2v2',
  shelving: 'M5 21V3h14v18M5 10h14M5 18h14M9 6v4m3-4 2 4',
  piano: 'M3 6h18v10H3zM5 16v4m14-4v4M7 6v6m3-6v6m5-6v6m3-6v6',
}

let frame = 0
const phone = matchMedia('(max-width: 640px)')
function follow() {
  const el = card.value
  if (!el) return
  if (phone.matches) {
    el.style.removeProperty('visibility')
    el.style.removeProperty('left')
    el.style.removeProperty('top')
    return
  }
  frame = requestAnimationFrame(follow)
  const p = props.position()
  el.style.visibility = p ? 'visible' : 'hidden'
  if (!p) return
  const left = Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, p.x - el.offsetWidth / 2))
  const above = p.y - el.offsetHeight - 24
  const top = above >= 8 ? above : Math.min(innerHeight - el.offsetHeight - 8, p.y + 24)
  el.style.left = left + 'px'
  el.style.top = Math.max(8, top) + 'px'
}
function reposition() {
  cancelAnimationFrame(frame)
  follow()
}
function outside(e: PointerEvent) {
  if (!card.value?.contains(e.target as Node)) emit('close')
}
onMounted(() => {
  follow()
  phone.addEventListener('change', reposition)
  document.addEventListener('pointerdown', outside, true)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  phone.removeEventListener('change', reposition)
  document.removeEventListener('pointerdown', outside, true)
})
</script>

<template>
  <aside ref="card" class="item-card" :aria-label="item.name">
    <div class="head">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path :d="icons[kind ?? ''] ?? drawers" /></svg>
      <div class="details">
        <strong>{{ item.name }}</strong>
        <span>{{ item.size.join(' × ') }} см · {{ item.required ? 'обязательный' : 'по желанию' }}</span>
      </div>
      <button class="btn btn--quiet btn--icon" title="Закрыть" aria-label="Закрыть" @click="emit('close')">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6" /></svg>
      </button>
    </div>
    <div class="samples" role="group" aria-label="Цвет">
      <button v-for="[label, hex] in swatches" :key="hex" :aria-label="label" :title="label"
              :aria-pressed="color === hex" :style="{ '--sample': hex }" @click="emit('color', hex)" />
    </div>
    <div class="actions">
      <button class="btn btn--small" :aria-expanded="panel === 'sizes'" @click="panel = panel === 'sizes' ? null : 'sizes'">Заменить</button>
      <button class="btn btn--small btn--primary" :aria-expanded="panel === 'shop'" @click="panel = panel === 'shop' ? null : 'shop'">Купить</button>
      <button class="btn btn--quiet btn--icon" title="Повернуть на 90°" aria-label="Повернуть" @click="emit('rotate')">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10a8 8 0 1 0-1 7M20 4v6h-6" /></svg>
      </button>
    </div>
    <div v-if="panel === 'sizes'" class="sizes">
      <button v-for="s in sizes" :key="s.join()" class="btn btn--small" :disabled="s.join() === item.size.join()"
              @click="emit('replace', s); panel = null">{{ s.join(' × ') }}</button>
      <span v-if="!sizes.length">Для этого предмета в каталоге нет вариантов.</span>
    </div>
    <div v-if="panel === 'shop'" class="shop">
      <span>поиск по размеру</span>
      <a v-for="link in links" :key="link.url" :href="link.url" target="_blank" rel="noopener noreferrer">{{ link.label }} ↗</a>
    </div>
    <div aria-live="polite">
      <p v-if="checking">Проверяем план…</p>
      <p v-else-if="error || issue" class="issue">{{ error || issue?.message }}</p>
    </div>
  </aside>
</template>

<style scoped>
.item-card { position: fixed; z-index: 10; width: 304px; max-height: calc(100dvh - 16px); overflow: auto;
  padding: 14px; border-radius: var(--r-l); background: var(--board); border: 1px solid var(--line);
  box-shadow: var(--shadow); font-size: 13px; }
.head, .samples, .actions, .sizes { display: flex; align-items: center; gap: 6px; }
.details { display: grid; min-width: 0; flex: 1; }
.details strong { font-size: 15px; line-height: 1.25; overflow-wrap: anywhere; }
span { color: var(--ink-2); font-size: 12px; }
svg { width: 19px; height: 19px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.icon { background: var(--paper); border-radius: var(--r-m); width: 38px; height: 38px; padding: 6px; flex: none; }
.samples { justify-content: space-between; margin: 8px 0; }
.samples button { display: grid; place-items: center; width: 38px; height: 38px; cursor: pointer; border: 0; background: none; padding: 0; }
.samples button::before { content: ''; width: 26px; height: 26px; border-radius: 50%; background: var(--sample); }
.samples button[aria-pressed=true]::before, .samples button:hover::before { outline: 2px solid var(--cobalt); outline-offset: 2px; }
.actions .btn--small, .sizes button { flex: 1; }
.sizes, .shop { margin-top: 10px; }
.sizes button { padding: 0 6px; font-size: 12px; }
.shop { display: grid; gap: 4px; }
.shop a { color: var(--cobalt); padding-block: 3px; text-decoration: none; }
.shop a:hover { text-decoration: underline; }
p { margin: 8px 0 0; }
.issue { padding: 8px; border-radius: var(--r-s); background: var(--signal-soft); color: var(--ink); }
@media (max-width: 1100px) {
  .shop a { display: flex; align-items: center; min-height: 40px; }
}
@media (max-width: 640px) {
  .item-card { inset: auto 0 0; width: 100%; max-height: 66dvh;
    padding: 16px 20px calc(16px + env(safe-area-inset-bottom)); border-radius: var(--r-l) var(--r-l) 0 0; }
  .samples button { width: 44px; height: 44px; }
}
</style>
