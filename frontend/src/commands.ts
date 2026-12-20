import { CATALOG, catalogFor, type CatalogItem } from './catalog.ts'
import type { Apartment, Furniture, Plan, Report, Variant, Wish } from './types'

/**
 * Разбор коротких команд текстом или голосом. Без языковой модели: правила понятны и предсказуемы.
 * Примеры: «добавь диван», «убери кресло», «стол у окна», «кровать и стол в разных комнатах»,
 * «поверни шкаф», «шкаф 120 на 60», «кресло необязательное», «пересчитай», «покажи с перепланировкой».
 */
export type Action =
  | { type: 'addFurniture'; item: Furniture }
  | { type: 'removeFurniture'; id: string }
  | { type: 'resize'; id: string; size: [number, number] }
  | { type: 'required'; id: string; value: boolean }
  | { type: 'addWish'; wish: Wish }
  | { type: 'removeWish'; id: string }
  | { type: 'rotate'; id: string }
  | { type: 'recalc' }
  | { type: 'variant'; value: 'base' | 'remodel' }
  | { type: 'walk' }
  | { type: 'tour' }

export interface Parsed { actions: Action[]; said: string[]; missed: string[] }

const r10 = (n: number) => Math.max(10, Math.round(n / 10) * 10)

function sizeIn(text: string): [number, number] | null {
  const m = text.match(/(\d{2,4})\s*(?:на|x|х|×|\*)\s*(\d{2,4})/i)
  return m ? [r10(+m[1]), r10(+m[2])] : null
}

/** Найти предмет квартиры, о котором речь в куске текста. */
function findItem(text: string, furniture: Furniture[], skip = new Set<string>()): Furniture | undefined {
  const t = text.toLowerCase()
  // по id: «D1», «w2»
  const words = t.split(/\s+/)
  const byId = furniture.find(f => !skip.has(f.id) && words.includes(f.id.toLowerCase()))
  if (byId) return byId
  const kind = catalogFor(t)
  const ordinal = /втор/.test(t) ? 1 : /трет/.test(t) ? 2 : 0
  const pool = furniture.filter(f => !skip.has(f.id) && (kind ? catalogFor(f.name)?.kind === kind.kind || kind.re.test(f.name) : t.includes(f.name.toLowerCase().slice(0, 5))))
  return pool[Math.min(ordinal, pool.length - 1)]
}

function newId(base: string, furniture: Furniture[]): string {
  const stem = base.replace(/[^A-Za-zА-Яа-я]/g, '').slice(0, 1).toUpperCase() || 'F'
  let n = 1
  while (furniture.some(f => f.id === `${stem}${n}`)) n++
  return `${stem}${n}`
}

function wishId(wishes: Wish[]): string {
  let n = 1
  while (wishes.some(w => w.id === `p${n}`)) n++
  return `p${n}`
}

function pairOf(text: string, furniture: Furniture[]): [Furniture, Furniture] | null {
  const parts = text.split(/\s+(?:и|от|с|со)\s+/i)
  if (parts.length < 2) return null
  const a = findItem(parts[0], furniture)
  const b = a && findItem(parts.slice(1).join(' '), furniture, new Set([a.id]))
  return a && b ? [a, b] : null
}

export function parseCommands(input: string, apt: Apartment): Parsed {
  const furniture = [...apt.furniture]
  const wishes = [...apt.wishes]
  const out: Parsed = { actions: [], said: [], missed: [] }
  const chunks = input.toLowerCase().replace(/ё/g, 'е')
    .split(/[.;,\n]|\s+(?:потом|затем|а еще|и еще)\s+/)
    .map(s => s.trim()).filter(Boolean)

  for (const c of chunks) {
    const before = out.actions.length
    if (/пересч|пересобер|рассчит|посчит/.test(c)) {
      out.actions.push({ type: 'recalc' }); out.said.push('Пересчитать квартиру')
    } else if (/без ремонт|как есть|исходн/.test(c)) {
      out.actions.push({ type: 'variant', value: 'base' }); out.said.push('Показать без ремонта')
    } else if (/перепланир|с ремонт|после ремонт/.test(c)) {
      out.actions.push({ type: 'variant', value: 'remodel' }); out.said.push('Показать с перепланировкой')
    } else if (/прогул|пройт|погуля|от первого/.test(c)) {
      out.actions.push({ type: 'walk' }); out.said.push('Прогулка по квартире')
    } else if (/экскурс|покажи квартиру|обзор|тур/.test(c)) {
      out.actions.push({ type: 'tour' }); out.said.push('Экскурсия')
    } else if (/гостиную|гостиной|общую\s+комнату|общей\s+комнате/.test(c)) {
      // Перемещение требует готового плана от /api/command, это не добавление мебели.
      out.missed.push(c)
    } else if (/(у|к|возле|около|рядом с)\s+окн/.test(c)) {
      const f = findItem(c, furniture)
      if (!f) { out.missed.push(c); continue }
      let wish = wishes.find(w => w.type === 'near_window' && w.items[0] === f.id)
      if (!wish) {
        wish = { id: wishId(wishes), type: 'near_window', items: [f.id] }
        wishes.push(wish)
      }
      out.actions.push({ type: 'addWish', wish }); out.said.push(`Пожелание: ${f.name} у окна`)
    } else if (/^(добав|купи|нужн|хочу)/.test(c)) {
      const count = /\bдве|два\b|\b2\b/.test(c) ? 2 : /\bтри\b|\b3\b/.test(c) ? 3 : 1
      const cat: CatalogItem | undefined = catalogFor(c)
      if (!cat) { out.missed.push(c); continue }
      const size = sizeIn(c) ?? cat.size
      for (let i = 0; i < count; i++) {
        if (furniture.length >= 14) { out.missed.push('В квартире уже 14 предметов'); break }
        const item: Furniture = { id: newId(cat.name, furniture), name: cat.name, size, required: !/необязат/.test(c) }
        furniture.push(item)
        out.actions.push({ type: 'addFurniture', item })
        out.said.push(`Добавить: ${item.name} ${size[0]}×${size[1]}`)
      }
    } else if (/^(убер|удал|выкин|без\s)/.test(c)) {
      const f = findItem(c, furniture)
      if (/пожелан/.test(c)) {
        const w = wishes.find(w => c.split(/\s+/).includes(w.id.toLowerCase()))
        if (w) { wishes.splice(wishes.indexOf(w), 1); out.actions.push({ type: 'removeWish', id: w.id }); out.said.push(`Убрать пожелание ${w.id}`) }
        else out.missed.push(c)
        continue
      }
      if (!f) { out.missed.push(c); continue }
      furniture.splice(furniture.indexOf(f), 1)
      out.actions.push({ type: 'removeFurniture', id: f.id }); out.said.push(`Убрать: ${f.name}`)
    } else if (/поверн|разверн|крутан/.test(c)) {
      const f = findItem(c, furniture)
      if (!f) { out.missed.push(c); continue }
      out.actions.push({ type: 'rotate', id: f.id }); out.said.push(`Повернуть: ${f.name}`)
    } else if (/(одн[а-яё]*|один) в комнат|отдельн[а-яё]* комнат[а-яё]* (для|под)|без друг[а-яё]* мебел|только для/.test(c)) {
      const rest = c.replace(/(одн[а-яё]*|один) в комнат[а-яё]*|отдельн[а-яё]* комнат[а-яё]* (для|под)|без друг[а-яё]* мебел[а-яё]*|только для/g, ' ')
      const a = findItem(rest.split(/\s+(?:и|с|со)\s+/)[0], furniture)
      const b = a && rest.split(/\s+(?:и|с|со)\s+/).length > 1 ? findItem(rest.split(/\s+(?:и|с|со)\s+/).slice(1).join(' '), furniture, new Set([a.id])) : undefined
      if (!a) { out.missed.push(c); continue }
      const items = b ? [a.id, b.id] : [a.id]
      const wish: Wish = { id: wishId(wishes), type: 'exclusive_room', items }
      wishes.push(wish)
      out.actions.push({ type: 'addWish', wish })
      out.said.push(`Пожелание: ${[a, b].filter(Boolean).map(f => f!.name).join(' и ')} — отдельная комната`)
    } else if (/разн[а-яё]* комнат|отдел|раздел|подальше/.test(c)) {
      const p = pairOf(c.replace(/отдели?т?ь?|раздели?т?ь?|в разн[а-яё]* комнат[а-яё]*|подальше/g, ' и '), furniture)
      if (!p) { out.missed.push(c); continue }
      const wish: Wish = { id: wishId(wishes), type: 'separate', items: [p[0].id, p[1].id] }
      wishes.push(wish)
      out.actions.push({ type: 'addWish', wish }); out.said.push(`Пожелание: ${p[0].name} и ${p[1].name} в разных комнатах`)
    } else if (/одн[а-яё]* комнат|вместе|рядом/.test(c)) {
      const p = pairOf(c.replace(/в одн[а-яё]* комнат[а-яё]*|вместе|рядом/g, ''), furniture)
      if (!p) { out.missed.push(c); continue }
      const wish: Wish = { id: wishId(wishes), type: 'same_room', items: [p[0].id, p[1].id] }
      wishes.push(wish)
      out.actions.push({ type: 'addWish', wish }); out.said.push(`Пожелание: ${p[0].name} и ${p[1].name} в одной комнате`)
    } else if (/необязат|обязат/.test(c)) {
      const f = findItem(c, furniture)
      if (!f) { out.missed.push(c); continue }
      const value = !/необязат|не обязат/.test(c)
      out.actions.push({ type: 'required', id: f.id, value })
      out.said.push(`${f.name}: ${value ? 'обязательный' : 'по желанию'}`)
    } else if (sizeIn(c)) {
      const f = findItem(c, furniture)
      if (!f) { out.missed.push(c); continue }
      const size = sizeIn(c)!
      out.actions.push({ type: 'resize', id: f.id, size }); out.said.push(`Размер: ${f.name} ${size[0]}×${size[1]}`)
    }
    if (out.actions.length === before && !out.missed.includes(c)) out.missed.push(c)
  }
  return out
}

export const COMMAND_HINTS = [
  'добавь диван',
  'стол у окна',
  'кровать и стол в разных комнатах',
  'поверни шкаф',
  'убери кресло',
  'покажи с перепланировкой',
  'экскурсия',
]

export { CATALOG }

interface CommandReply { commands: string[]; message: string; plan: Plan | null; report: Report | null }

export function interpretReply(reply: CommandReply, apartment: Apartment, plan: Plan | null) {
  if (!Array.isArray(reply?.commands) || !reply.commands.every(c => typeof c === 'string' && c.trim()) || typeof reply.message !== 'string') {
    throw new Error('Сервер вернул непонятный ответ на команду.')
  }
  const { commands, message, report } = reply
  if (reply.plan) {
    const items = reply.plan.items
    if (!plan || commands.length || !Array.isArray(items) || items.length !== plan.items.length ||
        !plan.items.every(old => items.some(p => p?.id === old.id && Number.isInteger(p.x) && Number.isInteger(p.y) && [0, 90, 180, 270].includes(p.angle))) ||
        !Array.isArray(report?.wishes) || !Array.isArray(report.violations)) throw new Error('Не удалось проверить полученную расстановку.')
    if (report.valid !== true) throw new Error(report.violations[0]?.message || message || 'Расстановка нарушает правила.')
    return { items, report, said: [message || 'Расстановка обновлена'] }
  }
  if (!commands.length) throw new Error(message || 'Уточните, что изменить в планировке.')
  const parsed = parseCommands(commands.join('; '), apartment)
  if (parsed.missed.length || !parsed.actions.length || parsed.actions.some(a => a.type === 'rotate')) {
    throw new Error('Не удалось применить команду. Уточните предмет и действие.')
  }
  const ids = new Set(apartment.wishes.map(w => w.id))
  for (const action of parsed.actions) {
    if (action.type === 'removeWish') ids.delete(action.id)
    if (action.type === 'addWish') ids.add(action.wish.id)
    if (ids.size > 8) throw new Error('Уже есть 8 пожеланий. Сначала уберите одно.')
  }
  return parsed
}

export async function requestCommand(text: string, apartment: Apartment, variant: Variant, plan: Plan | null) {
  if (text.length > 800) throw new Error('Сократите команду до 800 символов.')
  const body = JSON.stringify(plan ? { text, apartment, variant, plan } : { text, apartment })
  const response = await fetch('/api/command', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(30000),
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new Error(typeof data?.detail?.message === 'string' ? data.detail.message : `Сервис команд недоступен (${response.status}).`)
  return interpretReply(data, apartment, plan)
}
