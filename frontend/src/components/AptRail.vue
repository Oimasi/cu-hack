<script setup lang="ts">
import { bbox } from '../geometry'
import { retry, state, type AptState } from '../store'
import { isReason } from '../types'

defineEmits<{ add: [] }>()

function thumb(st: AptState) {
  const b = bbox(st.apt.outline)
  const pts = st.apt.outline.map(([x, y]) => `${x},${-y}`).join(' ')
  return { vb: `${b.x - 30} ${-(b.y + b.h) - 30} ${b.w + 60} ${b.h + 60}`, pts }
}

function wishLine(st: AptState) {
  const total = st.apt.wishes.length
  const cnt = (v: 'base' | 'remodel') => {
    const r = st.reports[v]
    const p = st.current?.[v]
    if (!p || isReason(p)) return '—'
    return r ? `${r.wishes.filter(w => w.met).length}/${total}` : '…'
  }
  return { base: cnt('base'), remodel: cnt('remodel'), total }
}

const STATUS: Record<AptState['status'], string> = {
  queued: 'В очереди', solving: 'Считаем', done: 'Готово', error: 'Ошибка',
}
</script>

<template>
  <nav class="rail" aria-label="Квартиры">
    <ul>
      <li v-for="st in state.apartments" :key="st.id">
        <button class="apt" :class="[st.status, { sel: st.id === state.selectedId }]"
                :aria-current="st.id === state.selectedId ? 'true' : undefined" @click="state.selectedId = st.id">
          <svg class="thumb" :viewBox="thumb(st).vb" aria-hidden="true">
            <polygon :points="thumb(st).pts" />
            <line v-for="w in st.apt.walls" :key="w.id" :x1="w.line[0]" :y1="-w.line[1]" :x2="w.line[2]" :y2="-w.line[3]"
                  :class="{ lb: w.load_bearing }" />
          </svg>
          <span class="meta">
            <span class="name"><b>{{ st.id }}</b> {{ st.apt.name }}</span>
            <span class="status">
              <span class="dot" />
              <template v-if="st.status === 'done'">
                <template v-if="wishLine(st).total">пожелания {{ wishLine(st).base }} → {{ wishLine(st).remodel }}</template>
                <template v-else>готово</template>
              </template>
              <template v-else-if="st.status === 'solving'">{{ st.phase || STATUS.solving }}</template>
              <template v-else-if="st.status === 'error'">{{ st.error }}</template>
              <template v-else>{{ STATUS[st.status] }}</template>
            </span>
          </span>
        </button>
        <button v-if="st.status === 'error'" class="btn btn--small retry" @click="retry(st)">Повторить</button>
      </li>
    </ul>
    <button class="btn btn--small add" @click="$emit('add')">Добавить квартиру</button>
  </nav>
</template>

<style scoped>
.rail { display: flex; flex-direction: column; gap: 10px; min-height: 0; }
ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; overflow: auto; }
li { display: grid; }
.apt {
  display: grid; grid-template-columns: 44px 1fr; gap: 10px; align-items: center; text-align: left;
  padding: 8px; border-radius: var(--r-m); border: 1.5px solid transparent; background: transparent; cursor: pointer;
}
.apt:hover { background: var(--paper-2); }
.apt.sel { background: var(--board); border-color: var(--ink); }
.thumb { width: 44px; height: 36px; }
.thumb polygon { fill: var(--board); stroke: var(--ink); stroke-width: 22; }
.apt.sel .thumb polygon { fill: var(--paper); }
.thumb line { stroke: var(--ink-2); stroke-width: 14; }
.thumb line.lb { stroke: var(--ink); stroke-width: 26; }
.meta { display: grid; gap: 2px; min-width: 0; }
.name { font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.name b { font-family: var(--font-display); font-weight: 600; font-size: 12.5px; margin-right: 4px; }
.status { display: flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--ink-2); min-width: 0; }
.status { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dot { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--ink-3); }
.done .dot { background: var(--ok); }
.error .dot { background: var(--signal); }
.error .status { color: var(--signal); }
.solving .dot { background: var(--cobalt); animation: pulse 1s ease-in-out infinite; }
.solving .status { color: var(--cobalt); }
@keyframes pulse { 50% { transform: scale(1.6); opacity: .5; } }
.retry { justify-self: start; margin: 0 0 6px 62px; }
.add { align-self: start; }

@media (max-width: 1100px) {
  .rail { flex-direction: row; align-items: center; }
  ul { display: flex; overflow-x: auto; gap: 6px; padding-bottom: 4px; scrollbar-width: thin; }
  li { flex: none; width: min(220px, 100%); }
  .name, .status { white-space: normal; overflow-wrap: anywhere; }
  .apt { gap: 6px; padding-inline: 6px; }
  .retry { margin-left: 8px; }
  .add { flex: none; }
}
</style>
