<script setup lang="ts">
import { computed, ref } from 'vue'
import { CATALOG, decorIdeas, decorLink, shopLinks } from '../catalog'
import { computeRooms, footprint, roomAt, wallsFor } from '../geometry'
import { inputsChanged, planOf, recalc, resetToAuto, type AptState } from '../store'
import type { Furniture, RemodelPlan, Variant, Wish, WishType } from '../types'
import { isReason } from '../types'
import { describeWish, WISH_TYPES } from '../wishes'
import PlanSvg from './PlanSvg.vue'

const props = defineProps<{ st: AptState; variant: Variant; selected: string }>()
const emit = defineEmits<{ variant: [v: Variant]; select: [id: string] }>()

const tab = ref<'summary' | 'furniture' | 'wishes' | 'shop'>('summary')
const VAR: Record<Variant, string> = { base: 'Без ремонта', remodel: 'С перепланировкой' }
const SHORT: Record<Variant, string> = { base: 'Без ремонта', remodel: 'Перепланировка' }
const name = (id: string) => props.st.apt.furniture.find(f => f.id === id)?.name ?? id

function card(v: Variant) {
  const p = props.st.current?.[v]
  const r = props.st.reports[v]
  const reason = p && isReason(p) ? p.reason : ''
  const plan = planOf(props.st, v)
  const placed = plan?.items.length ?? 0
  return {
    v, reason, plan,
    placed, total: props.st.apt.furniture.length,
    met: r ? r.wishes.filter(w => w.met).length : null,
    valid: r ? r.valid : null,
    violations: r?.violations.length ?? 0,
    checking: props.st.checking[v],
    checkError: props.st.checkError[v],
  }
}
const cards = computed(() => (['base', 'remodel'] as Variant[]).map(card))
const cur = computed(() => card(props.variant))
const report = computed(() => props.st.reports[props.variant])

const wishRows = computed(() => props.st.apt.wishes.map(w => {
  const res = (v: Variant) => props.st.reports[v]?.wishes.find(x => x.id === w.id)
  return { w, text: describeWish(w, props.st.apt.furniture), base: res('base'), remodel: res('remodel') }
}))

const unplaced = computed(() => {
  const plan = planOf(props.st, props.variant)
  if (!plan) return []
  const ids = new Set(plan.items.map(i => i.id))
  return props.st.apt.furniture.filter(f => !ids.has(f.id))
})

const changes = computed(() => {
  const p = planOf(props.st, 'remodel') as RemodelPlan | null
  if (!p) return null
  return {
    removed: p.remove.map(id => props.st.apt.walls.find(w => w.id === id)).filter(Boolean),
    added: p.add.map(w => ({ len: Math.hypot(w.line[2] - w.line[0], w.line[3] - w.line[1]), door: !!w.door })),
  }
})

// ---------- редактор мебели ----------
function touch() { inputsChanged(props.st) }
function addItem(kind: string) {
  const c = CATALOG.find(x => x.kind === kind)
  if (!c || props.st.apt.furniture.length >= 14) return
  const stem = c.name[0].toUpperCase()
  let n = 1
  while (props.st.apt.furniture.some(f => f.id === `${stem}${n}`)) n++
  props.st.apt.furniture.push({ id: `${stem}${n}`, name: c.name, size: [...c.size], required: true })
  touch()
}
function removeItem(f: Furniture) {
  props.st.apt.furniture = props.st.apt.furniture.filter(x => x !== f)
  props.st.apt.wishes = props.st.apt.wishes.filter(w => !w.items.includes(f.id))
  touch()
}
function setSize(f: Furniture, i: 0 | 1, v: number) {
  const n = Math.max(10, Math.min(1000, Math.round(v / 10) * 10))
  if (f.size[i] === n) return
  f.size[i] = n
  touch()
}
const addKind = ref('')

// ---------- редактор пожеланий ----------
function addWish() {
  if (props.st.apt.wishes.length >= 8 || !props.st.apt.furniture.length) return
  let n = 1
  while (props.st.apt.wishes.some(w => w.id === `p${n}`)) n++
  const f = props.st.apt.furniture
  props.st.apt.wishes.push({ id: `p${n}`, type: 'near_window', items: [f[0].id] })
  touch()
}
function setType(w: Wish, t: WishType) {
  w.type = t
  const need = WISH_TYPES.find(x => x.type === t)!.items
  const f = props.st.apt.furniture
  if (t === 'near_window') w.items = w.items.slice(0, 1)
  else if (w.items.length < need) w.items = [w.items[0], f.find(x => x.id !== w.items[0])?.id ?? w.items[0]]
  touch()
}
function removeWish(w: Wish) {
  props.st.apt.wishes = props.st.apt.wishes.filter(x => x !== w)
  touch()
}

// ---------- покупки ----------
const shop = computed(() => {
  const plan = planOf(props.st, props.variant)
  const walls = wallsFor(props.st.apt, props.variant, plan)
  const map = computeRooms(props.st.apt, walls)
  const byRoom = new Map<number, Furniture[]>()
  for (const p of plan?.items ?? []) {
    const f = props.st.apt.furniture.find(x => x.id === p.id)
    if (!f) continue
    const fp = footprint(f, p)
    const room = roomAt(map, fp.x + fp.w / 2, fp.y + fp.h / 2)
    if (!byRoom.has(room)) byRoom.set(room, [])
    byRoom.get(room)!.push(f)
  }
  return [...byRoom.entries()].map(([room, items], i) => {
    const r = map.rooms[room]
    const hasWindow = props.st.apt.windows.some(w => {
      const mx = (w[0] + w[2]) / 2, my = (w[1] + w[3]) / 2
      const probe: [number, number][] = [[mx, my + 15], [mx, my - 15], [mx + 15, my], [mx - 15, my]]
      return probe.some(([x, y]) => roomAt(map, x, y) === room)
    })
    return {
      title: `Комната ${i + 1}${r ? `, ${r.area.toLocaleString('ru-RU', { maximumFractionDigits: 1 })} м²` : ''}`,
      items, decor: decorIdeas(items.map(f => f.name), hasWindow),
    }
  })
})
</script>

<template>
  <aside class="insp" aria-label="Итоги и правки">
    <!-- быстрый выбор варианта -->
    <div class="cards" role="radiogroup" aria-label="Вариант планировки">
      <button v-for="c in cards" :key="c.v" class="card" :class="{ on: variant === c.v, missing: !!c.reason }"
              role="radio" :aria-checked="variant === c.v" @click="emit('variant', c.v)">
        <span class="card-title">{{ SHORT[c.v] }}</span>
        <span class="card-plan">
          <PlanSvg v-if="c.plan" :apt="st.apt" :plan="c.plan" :variant="c.v" compact :editable="false" />
          <span v-else-if="c.reason" class="nope">Вариант не найден</span>
          <span v-else class="nope">Считаем…</span>
        </span>
        <span class="card-stats">
          <template v-if="c.plan">
            <span v-if="st.apt.wishes.length" :class="['big', c.met === st.apt.wishes.length ? 'good' : '']">
              {{ c.met ?? '…' }}<small>/{{ st.apt.wishes.length }}</small>
            </span>
            <span class="sub">
              {{ st.apt.wishes.length ? 'пожеланий' : '' }}
              <br />мебель {{ c.placed }}/{{ c.total }}
            </span>
          </template>
        </span>
        <span v-if="c.valid === false" class="chip chip--bad flag">Нарушений: {{ c.violations }}</span>
        <span v-else-if="c.checking" class="chip chip--live flag">Проверяем</span>
      </button>
    </div>

    <div class="tabs" role="tablist">
      <button v-for="[k, t] in ([['summary', 'Итог'], ['furniture', 'Мебель'], ['wishes', 'Пожелания'], ['shop', 'Покупки']] as const)"
              :key="k" role="tab" :aria-selected="tab === k" @click="tab = k">{{ t }}</button>
    </div>

    <div class="body">
      <!-- ИТОГ -->
      <template v-if="tab === 'summary'">
        <p v-if="cur.reason" class="reason"><b>{{ VAR[variant] }}: вариант не найден.</b> {{ cur.reason }}</p>
        <p v-if="cur.checkError" class="warn">Проверка недоступна: {{ cur.checkError }}</p>
        <ul v-if="st.warnings.length" class="warnings">
          <li v-for="w in st.warnings" :key="w">{{ w }}</li>
        </ul>

        <section v-if="wishRows.length">
          <h3>Пожелания</h3>
          <table class="wt">
            <thead><tr><th scope="col"><span class="sr-only">Пожелание</span></th><th scope="col">Сейчас</th><th scope="col">С ремонтом</th></tr></thead>
            <tbody>
              <tr v-for="r in wishRows" :key="r.w.id">
                <th scope="row">
                  {{ r.text }}
                  <small v-if="(variant === 'base' ? r.base : r.remodel) && !(variant === 'base' ? r.base : r.remodel)!.met">
                    {{ (variant === 'base' ? r.base : r.remodel)!.message }}
                  </small>
                </th>
                <td v-for="v in (['base', 'remodel'] as const)" :key="v" :class="{ cur: v === variant }">
                  <span v-if="r[v]" :class="['mark', r[v]!.met ? 'yes' : 'no']" :title="r[v]!.message">
                    {{ r[v]!.met ? '✓' : '✕' }}<span class="sr-only">{{ r[v]!.met ? 'выполнено' : 'не выполнено' }}</span>
                  </span>
                  <span v-else class="mark">—</span>
                </td>
              </tr>
            </tbody>
          </table>
        </section>

        <section v-if="report && report.violations.length">
          <h3 class="bad">Нарушения — {{ VAR[variant].toLowerCase() }}</h3>
          <ul class="viol">
            <li v-for="(v, i) in report.violations" :key="i">
              <span>{{ v.message }}</span>
              <span class="items">
                <button v-for="id in v.items" :key="id" class="chip chip--bad" @click="emit('select', id)">{{ name(id) }}</button>
              </span>
            </li>
          </ul>
        </section>
        <p v-else-if="report && report.valid" class="okline">План проходит проверку: проходы 60 см, двери и окна свободны.</p>

        <section v-if="unplaced.length">
          <h3>Не поместилось</h3>
          <ul class="plain">
            <li v-for="f in unplaced" :key="f.id">{{ f.name }} <span class="muted">{{ f.required ? 'обязательный' : 'по желанию' }}</span></li>
          </ul>
        </section>

        <section v-if="changes && (changes.removed.length || changes.added.length)">
          <h3>Что меняем в перепланировке</h3>
          <ul class="plain">
            <li v-for="w in changes.removed" :key="w!.id"><span class="sw removed" />Убрать перегородку {{ w!.id }}</li>
            <li v-for="(w, i) in changes.added" :key="i"><span class="sw added" />Новая перегородка {{ (w.len / 100).toLocaleString('ru-RU') }} м{{ w.door ? ' с проёмом' : '' }}</li>
          </ul>
        </section>


      </template>

      <!-- МЕБЕЛЬ -->
      <template v-else-if="tab === 'furniture'">
        <ul class="ed">
          <li v-for="f in st.apt.furniture" :key="f.id" :class="{ sel: selected === f.id }" @click="emit('select', f.id)">
            <input v-model="f.name" class="input nm" :aria-label="`Название ${f.id}`" @change="touch" />
            <span class="sz">
              <input :value="f.size[0]" type="number" step="10" min="10" class="input num" :aria-label="`Ширина ${f.name}, см`" @change="setSize(f, 0, +($event.target as HTMLInputElement).value)" />
              ×
              <input :value="f.size[1]" type="number" step="10" min="10" class="input num" :aria-label="`Глубина ${f.name}, см`" @change="setSize(f, 1, +($event.target as HTMLInputElement).value)" />
            </span>
            <label class="req"><input v-model="f.required" type="checkbox" @change="touch" /> обязательно</label>
            <button class="btn btn--small btn--quiet btn--icon" :aria-label="`Убрать ${f.name}`" @click.stop="removeItem(f)">✕</button>
          </li>
        </ul>
        <div class="addrow">
          <select v-model="addKind" class="input" aria-label="Что добавить">
            <option value="" disabled>Добавить предмет…</option>
            <option v-for="c in CATALOG" :key="c.kind" :value="c.kind">{{ c.name }} {{ c.size[0] }}×{{ c.size[1] }}</option>
          </select>
          <button class="btn btn--small" :disabled="!addKind || st.apt.furniture.length >= 14" @click="addItem(addKind); addKind = ''">Добавить</button>
        </div>
        <p class="muted">Размеры кратны 10 см. Новые предметы появятся на плане после пересчёта.</p>
      </template>

      <!-- ПОЖЕЛАНИЯ -->
      <template v-else-if="tab === 'wishes'">
        <ul class="ed">
          <li v-for="w in st.apt.wishes" :key="w.id" class="wish">
            <select :value="w.type" class="input" :aria-label="`Тип пожелания ${w.id}`" @change="setType(w, ($event.target as HTMLSelectElement).value as WishType)">
              <option v-for="t in WISH_TYPES" :key="t.type" :value="t.type">{{ t.label }}</option>
            </select>
            <select v-for="(id, i) in w.items" :key="i" v-model="w.items[i]" class="input" :aria-label="`Предмет ${i + 1}`" @change="touch">
              <option v-for="f in st.apt.furniture" :key="f.id" :value="f.id">{{ f.name }} ({{ f.id }})</option>
            </select>
            <button class="btn btn--small btn--quiet btn--icon" :aria-label="`Удалить пожелание ${w.id}`" @click="removeWish(w)">✕</button>
          </li>
        </ul>
        <button class="btn btn--small" :disabled="st.apt.wishes.length >= 8" @click="addWish">Добавить пожелание</button>
        <p class="muted">Пожелания проверяются сразу. Чтобы сервис переставил мебель под них — пересчитайте.</p>
      </template>

      <!-- ПОКУПКИ -->
      <template v-else>
        <p class="muted">Поиск по размерам с плана. Ссылки ведут на поиск маркетплейса, мы не продаём мебель.</p>
        <section v-for="room in shop" :key="room.title">
          <h3>{{ room.title }}</h3>
          <ul class="shop">
            <li v-for="f in room.items" :key="f.id">
              <span class="sname">{{ f.name }} <small>{{ f.size[0] }}×{{ f.size[1] }} см</small></span>
              <span class="links">
                <a v-for="l in shopLinks(f.name, f.size)" :key="l.label" :href="l.url" target="_blank" rel="noopener">{{ l.label }}</a>
              </span>
            </li>
          </ul>
          <p class="decor">
            <a v-for="d in room.decor" :key="d" :href="decorLink(d)" target="_blank" rel="noopener" class="chip">{{ d }}</a>
          </p>
        </section>
      </template>
    </div>

    <footer class="foot" :class="{ dirty: st.inputsDirty }">
      <button class="btn" :class="st.inputsDirty ? 'btn--primary' : ''" :disabled="st.status === 'solving'" @click="recalc(st)">
        {{ st.status === 'solving' ? (st.phase || 'Считаем…') : 'Пересчитать квартиру' }}
      </button>
      <button v-if="st.edited && st.auto" class="btn btn--quiet btn--small" @click="resetToAuto(st)">Вернуть автоматический</button>
    </footer>
  </aside>
</template>

<style scoped>
.insp { display: flex; flex-direction: column; min-height: 0; background: var(--board); border-radius: var(--r-l); box-shadow: var(--shadow); overflow: hidden; }
.cards { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding: 12px; }
.card {
  position: relative; display: grid; gap: 6px; text-align: left; padding: 10px; border-radius: var(--r-m);
  border: 1.5px solid var(--line); background: var(--board); cursor: pointer; transition: border-color .15s, transform .15s;
}
.card:hover { border-color: var(--ink-3); }
.card.on { border-color: var(--cobalt); box-shadow: 0 0 0 3px var(--cobalt-soft); }
.card-title { font: 600 13px var(--font-display); }
.card-plan { height: 82px; display: grid; place-items: center; overflow: hidden; }
.card-plan :deep(svg) { height: 82px; width: 100%; }
.nope { font-size: 12.5px; color: var(--ink-3); }
.card-stats { display: flex; align-items: center; gap: 8px; min-height: 36px; }
.big { font: 600 28px/1 var(--font-display); letter-spacing: -0.04em; }
.big small { font-size: 15px; color: var(--ink-3); }
.big.good { color: var(--ok); }
.sub { font-size: 11.5px; color: var(--ink-2); line-height: 1.25; }
.flag { position: absolute; top: 8px; right: 8px; font-size: 11px; padding: 2px 7px; }

.tabs { display: flex; gap: 2px; padding: 0 12px; border-bottom: 1.5px solid var(--line); }
.tabs button { border: 0; background: none; padding: 10px 10px 9px; font-weight: 600; font-size: 13.5px; color: var(--ink-2); cursor: pointer; border-bottom: 2.5px solid transparent; margin-bottom: -1.5px; }
.tabs button[aria-selected='true'] { color: var(--ink); border-color: var(--ink); }

.body { flex: 1; overflow: auto; padding: 14px 16px 18px; display: grid; gap: 18px; align-content: start; }
h3 { font-size: 14px; margin-bottom: 8px; }
h3.bad { color: var(--signal); }
.reason { margin: 0; padding: 10px 12px; border-radius: var(--r-m); background: var(--signal-soft); color: #8e2414; font-size: 14px; }
.warn { margin: 0; color: var(--signal); font-size: 13.5px; }
.warnings { margin: 0; padding: 10px 12px 10px 28px; background: #fff6dc; border-radius: var(--r-m); font-size: 13.5px; }

.wt { width: 100%; border-collapse: collapse; font-size: 14px; }
.wt th, .wt td { padding: 7px 4px; border-bottom: 1px solid var(--line); vertical-align: top; }
.wt thead th { font-size: 11.5px; font-weight: 600; color: var(--ink-3); text-align: center; border-bottom: 0; padding-top: 0; }
.wt tbody th { text-align: left; font-weight: 500; }
.wt tbody th small { display: block; color: var(--signal); font-weight: 400; font-size: 12.5px; margin-top: 2px; }
.wt td { text-align: center; width: 64px; }
.wt td.cur { background: var(--cobalt-soft); }
.mark { display: inline-grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; font-weight: 700; font-size: 13px; color: var(--ink-3); }
.mark.yes { background: var(--ok); color: #fff; }
.mark.no { background: var(--signal-soft); color: var(--signal); }

.viol { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.viol li { display: grid; gap: 4px; font-size: 14px; }
.items { display: flex; gap: 4px; flex-wrap: wrap; }
.items .chip { border: 0; cursor: pointer; }
.okline { margin: 0; color: var(--ok); font-weight: 500; font-size: 14px; }
.plain { list-style: none; margin: 0; padding: 0; display: grid; gap: 5px; font-size: 14px; }
.muted { color: var(--ink-3); font-size: 12.5px; margin: 0; }
.sw { display: inline-block; width: 18px; height: 4px; background: var(--ink); vertical-align: middle; margin-right: 8px; border-radius: 2px; }
.sw.bearing { height: 8px; background: repeating-linear-gradient(45deg, #3b4146 0 3px, #8a9298 3px 5px); }
.sw.added { background: var(--cobalt); height: 6px; }
.sw.removed { background: repeating-linear-gradient(90deg, var(--signal) 0 5px, transparent 5px 8px); }
.sw.glass { background: var(--glass); }
.legend { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 12px; color: var(--ink-2); margin: 0; padding-top: 6px; border-top: 1px solid var(--line); }

.ed { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.ed li { display: grid; grid-template-columns: 1fr auto; gap: 6px; padding: 8px; border-radius: var(--r-m); background: var(--paper); align-items: center; }
.ed li.sel { box-shadow: inset 0 0 0 2px var(--cobalt); }
.nm { grid-column: 1 / 2; }
.sz { display: flex; align-items: center; gap: 4px; color: var(--ink-3); }
.num { width: 70px; }
.req { font-size: 13px; display: flex; gap: 6px; align-items: center; color: var(--ink-2); }
.ed li.wish { grid-template-columns: 1fr 1fr auto; }
@media (min-width: 641px) {
  .ed li.wish select:nth-child(n + 3) { grid-column: 2; }
  .ed li.wish select:first-child { grid-row: span 2; align-self: start; }
}
.addrow { display: flex; gap: 8px; }

.shop { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.shop li { display: grid; gap: 2px; font-size: 14px; }
.sname small { color: var(--ink-3); }
.links { display: flex; gap: 12px; font-size: 13px; }
.links a { color: var(--cobalt); font-weight: 600; text-underline-offset: 3px; }
.decor { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0 0; }
.decor a { text-decoration: none; }
.decor a:hover { background: var(--ink); color: var(--board); }

.foot { display: flex; gap: 8px; align-items: center; padding: 12px; border-top: 1.5px solid var(--line); flex-wrap: wrap; }
.foot.dirty { background: var(--cobalt-soft); }

@media (max-width: 1100px) {
  .links a, .decor a, .req { display: inline-flex; align-items: center; min-height: 40px; min-width: 40px; }
  .ed .input { min-height: 40px; }
  .addrow .input { min-width: 0; }
  .addrow button { flex: none; }
}
@media (max-width: 640px) {
  .ed li { grid-template-columns: auto 1fr auto; }
  .nm { grid-column: 1 / 3; }
  .sz { grid-area: 2 / 1; }
  .req { grid-area: 2 / 2 / 3 / -1; }
  .ed li.wish { grid-template-columns: minmax(0, 1fr) auto; }
  .wish select { grid-column: 1; min-width: 0; }
  .ed .btn--icon { grid-area: 1 / -2; }
}
</style>
