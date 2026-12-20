import { bbox, computeRooms, GRID, pointInPolygon, roomAt, signedArea, snap, wallsFor } from './geometry.ts'
import type { Apartment, Pt, Seg, Wall } from './types'

export interface Draft {
  outline: Pt[]
  closed: boolean
  entry: Seg | null
  windows: Seg[]
  walls: Omit<Wall, 'id'>[]
}

export function rectangle(width: number, depth: number): Pt[] {
  return [[0, 0], [width, 0], [width, depth], [0, depth]]
}

export function segment([x, y]: Pt, [u, v]: Pt): Seg {
  return [Math.min(x, u), Math.min(y, v), Math.max(x, u), Math.max(y, v)]
}

export const lengthOf = ([x, y, u, v]: Seg) => u - x + v - y
const vertical = (s: Seg) => s[0] === s[2]
const onGrid = (v: number) => v % GRID === 0
const valid = (s: Seg) => s.every(onGrid) && (vertical(s) || s[1] === s[3]) && lengthOf(s) > 0
const contains = (s: Seg, t: Seg) => s[0] <= t[0] && s[1] <= t[1] && s[2] >= t[2] && s[3] >= t[3]
const intersects = (s: Seg, t: Seg) => s[0] <= t[2] && s[1] <= t[3] && s[2] >= t[0] && s[3] >= t[1]

export function edges(points: Pt[], closed = true) {
  const lines = points.map((p, i) => segment(p, points[(i + 1) % points.length]))
  return closed ? lines : lines.slice(0, -1)
}

export function opening(line: Seg, width: number, center?: Pt): Seg {
  const axis = vertical(line) ? 1 : 0
  const middle = center?.[axis] ?? (line[axis] + line[axis + 2]) / 2
  const start = Math.max(line[axis], Math.min(line[axis + 2] - width, snap(middle - width / 2)))
  return vertical(line) ? [line[0], start, line[0], start + width] : [start, line[1], start + width, line[1]]
}

export function outlineError(points: Pt[], closed: boolean): string {
  if (closed && points.length < 4) return 'Для замыкания нужно хотя бы четыре угла.'
  const { w, h } = bbox(points)
  if (w > 1000 || h > 1000) return 'Габариты квартиры не должны превышать 1000 × 1000 см.'
  const lines = edges(points, closed)
  for (const [i, line] of lines.entries()) {
    if (!valid(line)) return 'Ставьте разные точки по горизонтали или вертикали с шагом 10 см.'
    for (let j = 0; j < i; j++) {
      if (j === i - 1 || (closed && j === 0 && i === lines.length - 1)) {
        if (vertical(line) === vertical(lines[j])) return 'Здесь нужен поворот на 90°. Переместите предыдущую точку.'
      } else if (intersects(line, lines[j])) return 'Стены контура не должны пересекаться или касаться друг друга.'
    }
  }
  return ''
}

// Двигаем обе примыкающие стороны параллельно самим себе.
export function moveVertex(points: Pt[], closed: boolean, index: number, to: Pt): Pt[] {
  const next = points.slice()
  for (let j of [index - 1, index + 1]) {
    if (closed) j = (j + points.length) % points.length
    const p = points[j]
    if (p) next[j] = p[0] === points[index][0] ? [to[0], p[1]] : [p[0], to[1]]
  }
  next[index] = to
  return next
}

// Участки длиной в одну клетку. Для каждой стороны берём центр соседней клетки.
function everySide(line: Seg, test: (a: Pt, b: Pt) => boolean) {
  const [x, y] = line
  const r = GRID / 2
  for (let d = r; d < lengthOf(line); d += GRID) {
    if (vertical(line) ? !test([x - r, y + d], [x + r, y + d]) : !test([x + d, y - r], [x + d, y + r])) return false
  }
  return true
}

export function fixturesError(d: Draft): string {
  const outer = edges(d.outline)
  if (d.entry && lengthOf(d.entry) !== 90) return 'Ширина входа должна быть 90 см.'
  const openings = d.entry ? [d.entry, ...d.windows] : d.windows
  for (const [i, s] of openings.entries()) {
    if (!valid(s) || !outer.some(e => contains(e, s))) return 'Вход и каждое окно должны лежать целиком на одной наружной стене.'
    if (openings.slice(0, i).some(t => intersects(s, t))) return 'Окна и вход не должны пересекаться или касаться друг друга.'
  }
  if (d.walls.length > 3) return 'Можно добавить не больше трёх перегородок.'
  for (const [i, { line, door }] of d.walls.entries()) {
    if (!valid(line) || !everySide(line, (a, b) => pointInPolygon(...a, d.outline) && pointInPolygon(...b, d.outline)))
      return 'Проведите перегородку внутри квартиры, без выхода за контур.'
    if (!door || !valid(door) || !contains(line, door) || lengthOf(door) < 80 || lengthOf(door) > 120 ||
      (line[0] === door[0] && line[1] === door[1]) || (line[2] === door[2] && line[3] === door[3]))
      return 'Для проёма нужно 80–120 см и хотя бы по 10 см стены с обеих сторон.'
    if (openings.some(s => intersects(s, line))) return 'Перегородка не должна касаться окна или входа.'
    for (const other of d.walls.slice(0, i)) {
      const s = other.line
      if (!intersects(s, line)) continue
      if (intersects(s, door) || (other.door && intersects(line, other.door))) return 'Не ставьте перегородку в дверном проёме.'
      const dx = Math.min(s[2], line[2]) - Math.max(s[0], line[0])
      const dy = Math.min(s[3], line[3]) - Math.max(s[1], line[1])
      if (dx || dy) return 'Перегородки не должны накладываться друг на друга.'
      const x = Math.max(s[0], line[0]), y = Math.max(s[1], line[1])
      if (![s, line].some(t => (t[0] === x && t[1] === y) || (t[2] === x && t[3] === y)))
        return 'Соедините перегородки углом или буквой Т, без пересечения крест-накрест.'
    }
  }
  return ''
}

function apartment(d: Draft, name: string, entry: Seg): Apartment {
  return {
    id: 'MY', name, outline: d.outline, entry, windows: d.windows,
    walls: d.walls.map((wall, i) => ({ ...wall, id: `w${i + 1}` })), furniture: [], wishes: [],
  }
}

export function draftRooms(d: Draft) {
  // При разметке комнат все двери закрыты, вход ещё может быть не выбран.
  const apt = apartment(d, '', d.entry ?? [0, 0, 0, 0])
  return computeRooms(apt, wallsFor(apt, 'base'))
}

export function finishDraft(d: Draft, name: string): { error: string } | { apt: Apartment } {
  if (!name.trim()) return { error: 'Введите название квартиры.' }
  if (!d.closed) return { error: 'Замкните контур нажатием на первую точку.' }
  const error = outlineError(d.outline, true) || fixturesError(d)
  if (error) return { error }
  if (!d.entry) return { error: 'Выберите «Вход» и нажмите на наружную стену.' }
  const rooms = draftRooms(d)
  for (const { line } of d.walls) {
    if (!everySide(line, (a, b) => roomAt(rooms, ...a) !== roomAt(rooms, ...b)))
      return { error: 'У перегородки свободный конец. Соедините её с другой стеной или удалите ластиком.' }
  }

  const { x, y } = bbox(d.outline)
  const shift = ([a, b, c, e]: Seg): Seg => [a - x, b - y, c - x, e - y]
  const apt = apartment(d, name.trim(), shift(d.entry))
  apt.outline = d.outline.map(([u, v]) => [u - x, v - y])
  if (signedArea(apt.outline) < 0) apt.outline.reverse()
  apt.windows = d.windows.map(shift)
  apt.walls = apt.walls.map(w => ({ ...w, line: shift(w.line), door: w.door && shift(w.door) }))
  return { apt }
}

// Окна, вход и концы перегородок следуют за смещённой наружной стеной.
export function reshape(d: Draft, outline: Pt[]): Draft {
  if (!d.closed) return { ...d, outline }
  const before = edges(d.outline), after = edges(outline)
  function follow(s: Seg): Seg {
    const i = before.findIndex(e => contains(e, s))
    if (i < 0) return s
    const [x, y] = after[i]
    return vertical(before[i]) ? [x, s[1], x, s[3]] : [s[0], y, s[2], y]
  }
  function end(x: number, y: number): Pt {
    const [u, v] = follow([x, y, x, y])
    return [u, v]
  }
  const walls = d.walls.map(w => {
    const [x, y, u, v] = w.line
    const line: Seg = [...end(x, y), ...end(u, v)]
    if (line.every((n, i) => n === w.line[i])) return w
    return { ...w, line, door: w.door && opening(line, lengthOf(w.door)) }
  })
  return { ...d, outline, entry: d.entry && follow(d.entry), windows: d.windows.map(follow), walls }
}
