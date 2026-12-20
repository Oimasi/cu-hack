import { reactive } from 'vue'
import { ApiError, solve, validate, type OnEvent } from './api'
import type {
  Apartment, ApartmentResult, Batch, BasePlan, Placed, Plan, RemodelPlan, Report, Variant,
} from './types'
import { isReason } from './types'

export type Status = 'queued' | 'solving' | 'done' | 'error'
export type Source = 'batch' | 'builder' | 'generate' | 'interpret' | 'share'

export interface AptState {
  id: string
  source: Source
  apt: Apartment
  status: Status
  error: string
  /** Первый автоматический результат — только он попадает в results.json. */
  auto: ApartmentResult | null
  current: ApartmentResult | null
  reports: Record<Variant, Report | null>
  checking: Record<Variant, boolean>
  checkError: Record<Variant, string>
  inputsDirty: boolean
  edited: boolean
  warnings: string[]
  buildKey: number
  /** Что сейчас делает сервер — для подписи во время построения. */
  phase: string
}

export const state = reactive({
  apartments: [] as AptState[],
  selectedId: '' as string,
  batchName: '' as string,
  running: false,
  toast: '' as string,
})

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v))

export function selected(): AptState | undefined {
  return state.apartments.find(a => a.id === state.selectedId)
}

export function toast(msg: string) {
  state.toast = msg
  clearTimeout((toast as unknown as { t?: number }).t)
  ;(toast as unknown as { t?: number }).t = window.setTimeout(() => (state.toast = ''), 3200)
}

function makeState(apt: Apartment, source: Source): AptState {
  return {
    id: apt.id, source, apt: clone(apt), status: 'queued', error: '',
    auto: null, current: null,
    reports: { base: null, remodel: null },
    checking: { base: false, remodel: false },
    checkError: { base: '', remodel: '' },
    inputsDirty: false, edited: false, warnings: [], buildKey: 0, phase: '',
  }
}

/** Проверка корня batch.json по FORMAT.md. Ошибки отдельных квартир ловит сервер. */
export function parseBatch(text: string): Batch {
  let data: unknown
  try { data = JSON.parse(text) } catch { throw new Error('Файл не читается как JSON') }
  const b = data as Partial<Batch>
  if (!b || typeof b !== 'object') throw new Error('В файле нет объекта с квартирами')
  if (b.version !== 1) throw new Error('Нужна version: 1')
  if (b.unit !== 'cm') throw new Error('Нужна unit: "cm"')
  if (b.grid !== 10) throw new Error('Нужна grid: 10')
  if (!Array.isArray(b.apartments) || b.apartments.length < 1 || b.apartments.length > 10)
    throw new Error('В apartments должно быть от 1 до 10 квартир')
  const ids = new Set<string>()
  b.apartments.forEach((a, i) => {
    if (!a || typeof a.id !== 'string' || !a.id) throw new Error(`У квартиры №${i + 1} нет id`)
    if (ids.has(a.id)) throw new Error(`id ${a.id} повторяется`)
    ids.add(a.id)
  })
  return b as Batch
}

export function loadBatch(batch: Batch, name: string) {
  state.apartments = batch.apartments.map(a => makeState(a, 'batch'))
  state.batchName = name
  state.selectedId = state.apartments[0]?.id ?? ''
  runQueue()
}

function uniqueId(id: string): string {
  let n = 2, out = id
  while (state.apartments.some(a => a.id === out)) out = `${id}-${n++}`
  return out
}

/** Квартира из /api/generate или /api/interpret: её ответ и есть первый автоматический расчёт. */
export function addSolved(apt: Apartment, result: ApartmentResult, reports: AptState['reports'], source: Source, warnings: string[] = []) {
  const id = uniqueId(apt.id || 'NEW')
  const st = makeState({ ...apt, id }, source)
  st.status = 'done'
  st.auto = clone({ ...result, id })
  st.current = clone({ ...result, id })
  st.reports = { base: reports?.base ?? null, remodel: reports?.remodel ?? null }
  st.warnings = warnings
  st.buildKey = 1
  state.apartments.push(st)
  state.selectedId = id
  return st
}

/** Квартира из конструктора: считаем как ещё одну квартиру набора. */
export function enqueue(apt: Apartment, source: Source = 'builder'): AptState {
  const id = uniqueId(apt.id || 'MY')
  const st = makeState({ ...apt, id }, source)
  state.apartments.push(st)
  state.selectedId = id
  runQueue()
  return st
}

/** Черновик квартиры, пока /generate или /interpret ещё строит её. */
export function addPending(apt: Apartment, source: Source): AptState {
  const id = uniqueId(apt.id || 'NEW')
  const st = makeState({ ...apt, id }, source)
  st.status = 'solving'
  st.phase = 'Квартира получена, расставляем мебель'
  st.buildKey = 1
  state.apartments.push(st)
  state.selectedId = id
  return st
}

/** Завершить черновик ответом сервера. */
export function finishPending(st: AptState, apt: Apartment, result: ApartmentResult, reports: AptState['reports'], warnings: string[] = []) {
  st.apt = clone({ ...apt, id: st.id })
  st.auto = clone({ ...result, id: st.id })
  st.current = clone({ ...result, id: st.id })
  st.reports = { base: reports?.base ?? null, remodel: reports?.remodel ?? null }
  st.warnings = warnings
  st.status = 'done'
  st.phase = ''
}

export function removeApartment(st: AptState) {
  state.apartments = state.apartments.filter(a => a !== st)
  if (state.selectedId === st.id) state.selectedId = state.apartments[0]?.id ?? ''
}

export function addShared(apt: Apartment, result: ApartmentResult) {
  const st = addSolved(apt, result, { base: null, remodel: null }, 'share')
  ;(['base', 'remodel'] as Variant[]).forEach(v => scheduleValidate(st, v, 0))
  return st
}

const VARIANT_RU = { base: 'без ремонта', remodel: 'с перепланировкой' } as const

/** Обработчик событий стрима: показываем промежуточные снимки, но не трогаем экспорт. */
export function liveHandler(st: AptState): OnEvent {
  return e => {
    if (e.type === 'start') st.phase = 'Запрос принят'
    else if (e.type === 'search') st.phase = `Ищем вариант ${VARIANT_RU[e.variant]}`
    else if (e.type === 'preview' || e.type === 'variant') {
      if (!st.current) st.current = { id: st.id, base: { items: [] }, remodel: { items: [], remove: [], add: [] } }
      const plan = clone(e.plan)
      if (e.variant === 'remodel' && !isReason(plan)) {
        const r = plan as RemodelPlan
        r.remove ??= []
        r.add ??= []
      }
      ;(st.current as unknown as Record<Variant, unknown>)[e.variant] = plan
      if (e.type === 'variant') {
        st.reports[e.variant] = e.report
        st.phase = `Вариант ${VARIANT_RU[e.variant]} готов`
      }
    }
  }
}

export async function runQueue() {
  if (state.running) return
  state.running = true
  try {
    for (;;) {
      const st = state.apartments.find(a => a.status === 'queued')
      if (!st) break
      st.status = 'solving'
      st.phase = 'Отправляем квартиру'
      try {
        const r = await solve(st.apt, liveHandler(st))
        st.auto = clone({ ...r.result, id: st.id })
        st.current = clone({ ...r.result, id: st.id })
        st.reports = { base: r.reports.base, remodel: r.reports.remodel }
        st.status = 'done'
        st.phase = ''
      } catch (e) {
        st.status = 'error'
        st.error = e instanceof Error ? e.message : 'Неизвестная ошибка'
      }
    }
  } finally {
    state.running = false
  }
}

export function retry(st: AptState) {
  st.status = 'queued'
  st.error = ''
  runQueue()
}

/** Пересчёт выбранной квартиры с изменёнными мебелью и пожеланиями. Экспорт не меняется. */
export async function recalc(st: AptState) {
  st.status = 'solving'
  st.phase = 'Пересчитываем'
  try {
    const r = await solve(st.apt, liveHandler(st))
    st.current = clone({ ...r.result, id: st.id })
    st.reports = { base: r.reports.base, remodel: r.reports.remodel }
    if (!st.auto) st.auto = clone({ ...r.result, id: st.id })
    st.status = 'done'
    st.inputsDirty = false
    st.edited = true
    st.phase = ''
    toast('Квартира пересчитана')
  } catch (e) {
    st.status = st.current ? 'done' : 'error'
    const msg = e instanceof Error ? e.message : 'Неизвестная ошибка'
    if (!st.current) st.error = msg
    toast(`Пересчёт не удался: ${msg}`)
  }
}

export function planOf(st: AptState, v: Variant): Plan | null {
  const p = st.current?.[v]
  return p && !isReason(p) ? (p as Plan) : null
}

export function moveItem(st: AptState, v: Variant, placed: Placed) {
  const plan = planOf(st, v)
  if (!plan) return
  const i = plan.items.findIndex(p => p.id === placed.id)
  if (i < 0) return
  const old = plan.items[i]
  if (old.x === placed.x && old.y === placed.y && old.angle === placed.angle) return
  plan.items[i] = { ...placed }
  st.edited = true
  scheduleValidate(st, v)
}

const timers = new Map<string, number>()
const aborts = new Map<string, AbortController>()

/** Проверка плана после каждого изменения: последний запрос отменяет предыдущий. */
export function scheduleValidate(st: AptState, v: Variant, delay = 160) {
  const key = `${st.id}:${v}`
  clearTimeout(timers.get(key))
  timers.set(key, window.setTimeout(async () => {
    const plan = planOf(st, v)
    if (!plan) return
    aborts.get(key)?.abort()
    const ac = new AbortController()
    aborts.set(key, ac)
    st.checking[v] = true
    try {
      const body: Plan = v === 'base'
        ? { items: plan.items } as BasePlan
        : { items: plan.items, remove: (plan as RemodelPlan).remove ?? [], add: (plan as RemodelPlan).add ?? [] }
      st.reports[v] = await validate(st.apt, v, body, ac.signal)
      st.checkError[v] = ''
    } catch (e) {
      if (ac.signal.aborted) return
      st.checkError[v] = e instanceof ApiError ? e.message : 'Проверка не выполнена'
    } finally {
      if (aborts.get(key) === ac) st.checking[v] = false
    }
  }, delay))
}

/** Изменили мебель или пожелания: убираем удалённые предметы и сразу проверяем. */
export function inputsChanged(st: AptState) {
  st.inputsDirty = true
  st.edited = true
  const ids = new Set(st.apt.furniture.map(f => f.id))
  for (const v of ['base', 'remodel'] as Variant[]) {
    const plan = planOf(st, v)
    if (plan) plan.items = plan.items.filter(p => ids.has(p.id))
    scheduleValidate(st, v)
  }
}

export function resetToAuto(st: AptState) {
  if (!st.auto) return
  st.current = clone(st.auto)
  st.edited = false
  st.inputsDirty = false
  ;(['base', 'remodel'] as Variant[]).forEach(v => scheduleValidate(st, v, 0))
}

/** results.json: только первые автоматические результаты, по одной записи на id. */
export function exportResults(): string {
  const results = state.apartments
    .filter(a => a.auto || a.status === 'error')
    .map(a => a.auto ?? {
      id: a.id,
      base: { reason: `Расчёт не выполнен: ${a.error}`.slice(0, 500) },
      remodel: { reason: `Расчёт не выполнен: ${a.error}`.slice(0, 500) },
    })
  return JSON.stringify({ results }, null, 2)
}

export function download(name: string, content: Blob | string, type = 'application/json') {
  const blob = typeof content === 'string' ? new Blob([content], { type }) : content
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function wishStats(r: Report | null, total: number) {
  if (!r) return null
  return { met: r.wishes.filter(w => w.met).length, total: total || r.wishes.length }
}
