import { bbox, computeRooms, GRID, outlineEdges, pointInPolygon, roomAt, signedArea, snap, wallsFor } from './geometry.ts'
import type { Apartment, Pt, Seg, Wall } from './types'

export const MAX_SIDE = 2000
export const MAX_WALLS = 12

export interface Draft {
  imported?: boolean
  outline: Pt[]
  closed: boolean
  entry: Seg | null
  windows: Seg[]
  walls: (Omit<Wall, 'id'> & { id?: string })[]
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
  if (w > MAX_SIDE || h > MAX_SIDE) return `Габариты квартиры не должны превышать ${MAX_SIDE} × ${MAX_SIDE} см.`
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
  if (!d.imported && d.entry && lengthOf(d.entry) !== 90) return 'Ширина входа должна быть 90 см.'
  const openings = d.entry ? [d.entry, ...d.windows] : d.windows
  for (const [i, s] of openings.entries()) {
    if (!valid(s) || !outer.some(e => contains(e, s))) return 'Вход и каждое окно должны лежать целиком на одной наружной стене.'
    if (openings.slice(0, i).some(t => intersects(s, t))) return 'Окна и вход не должны пересекаться или касаться друг друга.'
  }
  if (d.walls.length > MAX_WALLS) return `Можно добавить не больше ${MAX_WALLS} перегородок.`
  for (const [i, { id, line, door }] of d.walls.entries()) {
    if (!valid(line) || !everySide(line, (a, b) => pointInPolygon(...a, d.outline) && pointInPolygon(...b, d.outline)))
      return 'Проведите перегородку внутри квартиры, без выхода за контур.'
    if (!door || !valid(door) || !contains(line, door)) return 'Проём должен целиком лежать на перегородке.'
    // В FORMAT.md отступы и ширина ограничены только для новых перегородок.
    if (!id && (lengthOf(door) < 80 || lengthOf(door) > 120 ||
      (line[0] === door[0] && line[1] === door[1]) || (line[2] === door[2] && line[3] === door[3])))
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
  const ids = new Set(d.walls.map(w => w.id))
  let serial = 1
  const walls = d.walls.map(wall => {
    while (ids.has(`w${serial}`)) serial++
    return { ...wall, id: wall.id ?? `w${serial++}` }
  })
  return {
    id: 'MY', name, outline: d.outline, entry, windows: d.windows,
    walls, furniture: [], wishes: [],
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
    return { ...w, line }
  })
  return { ...d, outline, entry: d.entry && follow(d.entry), windows: d.windows.map(follow), walls }
}

export type Shape = 'rectangle' | 'corner' | 'niche'
export interface Dimensions {
  shape: Shape
  width: number
  depth: number
  cutWidth: number
  cutDepth: number
}

export function templateOutline({ shape, width: w, depth: h, cutWidth, cutDepth: y }: Dimensions): Pt[] {
  if (shape === 'rectangle') return rectangle(w, h)
  const left = shape === 'corner' ? w - cutWidth : snap((w - cutWidth) / 2)
  const right = left + cutWidth
  const points: Pt[] = [[0, 0], [left, 0], [left, y], [right, y]]
  if (shape === 'niche') points.push([right, 0], [w, 0])
  return [...points, [w, h], [0, h]]
}

// Не заменяем произвольный контур похожим шаблоном при смене режима.
export function templateSize(outline: Pt[]): Dimensions | undefined {
  if (![4, 6, 8].includes(outline.length)) return
  const { w: width, h: depth } = bbox(outline)
  const shape: Shape = outline.length === 4 ? 'rectangle' : outline.length === 6 ? 'corner' : 'niche'
  const cutWidth = shape === 'rectangle' ? snap(width / 3) : outline[3][0] - outline[1][0]
  const cutDepth = shape === 'rectangle' ? snap(depth * .4) : outline[2][1]
  if (width < 200 || depth < 200) return
  if (shape !== 'rectangle' && (cutDepth < 120 || depth - cutDepth < 240 ||
    cutWidth < 120 || width - cutWidth < (shape === 'corner' ? 160 : 320))) return
  const size = { shape, width, depth, cutWidth, cutDepth }
  const points = templateOutline(size)
  if (points.length === outline.length && points.every(([x, y], i) => x === outline[i][0] && y === outline[i][1])) return size
}

// Первая стена делит длинную сторону. Следующие отделяют комнаты по бокам.
// В месте выреза стена заканчивается на наружной границе, а не внутри ниши.
export function roomWalls(size: Dimensions, count: number, positions: number[] = []): Draft['walls'] {
  if (count === 1) return []
  const { shape, width, depth, cutWidth } = size
  const rotate = shape === 'rectangle' && depth > width
  const [w, h] = rotate ? [depth, width] : [width, depth]
  const cut = shape === 'rectangle' ? 0 : size.cutDepth
  const left = shape === 'corner' ? w - cutWidth : snap((w - cutWidth) / 2)
  const right = left + cutWidth
  const x = positions[0] ?? (shape === 'corner' ? left : snap(w / 2))
  const base = cut && x >= left && x <= right ? cut : 0
  const a = positions[1] ?? (cut || snap(h / 2))
  const b = positions[2] ?? (shape === 'niche' ? cut : snap((h + cut) / 2))
  const lines: Seg[] = [[x, base, x, h]]
  if (count >= 3) lines.push([0, a, cut && a <= cut ? Math.min(left, x) : x, a])
  if (count >= 4) lines.push([cut && b <= cut ? Math.max(right, x) : x, b, w, b])

  // Ставим дверь в самом длинном свободном участке между примыканиями.
  const joins = [base, ...lines.slice(1).filter(s => s[0] === x || s[2] === x).map(s => s[1]), h].sort((a, b) => a - b)
  let gap: Seg = [x, base, x, base]
  for (let i = 1; i < joins.length; i++) {
    if (joins[i] - joins[i - 1] > lengthOf(gap)) gap = [x, joins[i - 1], x, joins[i]]
  }
  const orient = ([x, y, u, v]: Seg): Seg => rotate ? [y, x, v, u] : [x, y, u, v]
  return lines.map((line, i) => {
    const space = i ? line : gap
    const door = opening(space, lengthOf(space) >= 110 ? 90 : 80)
    return { line: orient(line), door: orient(door), load_bearing: false }
  })
}

export function wallPositions(walls: Draft['walls']) {
  return walls.map(({ line }) => line[vertical(line) ? 0 : 1])
}

export function movePartition(d: Draft, size: Dimensions, index: number, position: number): Draft | undefined {
  const positions = wallPositions(d.walls)
  positions[index] = snap(position)
  const walls = roomWalls(size, d.walls.length + 1, positions)
  const { width, depth, shape, cutDepth } = size
  const rotated = shape === 'rectangle' && depth > width
  const [w, h] = rotated ? [depth, width] : [width, depth]
  const [x, a, b] = positions
  // Оставляем место для прохода и не даём стене перескочить через вырез.
  if (x < 100 || x > w - 100 || [a, b].some(y => y < 90 || y > h - 90)) return
  if (shape === 'corner' && b !== undefined && b < cutDepth + 90) return
  if (shape === 'niche' && (x < d.outline[1][0] || x > d.outline[3][0])) return
  walls.forEach((wall, i) => { wall.load_bearing = d.walls[i].load_bearing })
  const next = { ...d, walls }
  if (!fixturesError(next) && draftRooms(next).rooms.length === walls.length + 1) return next
}

export type Fixture = 'entry' | 'window'

// Ищем ближайшее место на выбранной стене, обходя перегородки и другие окна.
export function placeFixture(d: Draft, kind: Fixture, line: Seg, point: Pt, width = kind === 'entry' ? 90 : 140) {
  const axis = vertical(line) ? 1 : 0
  const start = opening(line, width, point)[axis]
  for (let offset = 0; offset <= lengthOf(line) - width; offset += GRID) {
    for (const n of offset ? [start - offset, start + offset] : [start]) {
      if (n < line[axis] || n + width > line[axis + 2]) continue
      const s: Seg = vertical(line) ? [line[0], n, line[0], n + width] : [n, line[1], n + width, line[1]]
      const next = kind === 'entry' ? { ...d, entry: s } : { ...d, windows: [...d.windows, s] }
      if (!fixturesError(next)) return next
    }
  }
}

export function toggleFixture(d: Draft, kind: Fixture, line: Seg, point: Pt) {
  const axis = vertical(line) ? 1 : 0
  const hit = (s: Seg) => contains(line, s) && point[axis] >= s[axis] - GRID && point[axis] <= s[axis + 2] + GRID
  if (kind === 'entry' && d.entry && hit(d.entry)) return { ...d, entry: null }
  if (kind === 'window' && d.windows.some(hit)) return { ...d, windows: d.windows.filter(s => !hit(s)) }
  const next = placeFixture(d, kind, line, point)
  // Повторное нажатие в ту же точку должно найти добавленный проём.
  if (next && hit(kind === 'entry' ? next.entry! : next.windows.at(-1)!)) return next
}

export function entrySide(d: Draft) {
  if (!d.entry) return ''
  const i = edges(d.outline).findIndex(e => contains(e, d.entry!))
  if (i < 0) return ''
  const { nx, ny } = outlineEdges(d.outline)[i]
  return nx ? (nx < 0 ? 'слева' : 'справа') : (ny < 0 ? 'снизу' : 'сверху')
}

// При изменении размеров сохраняем проёмы на тех же сторонах, если хватает места.
export function rebuildPlan(d: Draft, size: Dimensions, count: number): Draft {
  const outline = templateOutline(size)
  const walls = roomWalls(size, count)
  walls.forEach((wall, i) => { wall.load_bearing = d.walls[i]?.load_bearing ?? false })
  let next: Draft = { outline, walls, closed: true, entry: null, windows: [] }
  const before = edges(d.outline), after = edges(outline)
  function restore(kind: Fixture, s: Seg) {
    const index = before.findIndex(e => contains(e, s))
    if (index < 0) return
    const edge = before.length === after.length ? after[index] : after.find(e => contains(e, s))
    if (!edge) return
    const axis = vertical(s) ? 1 : 0
    const point: Pt = [s[0], s[1]]
    const fraction = (s[axis] + lengthOf(s) / 2 - before[index][axis]) / lengthOf(before[index])
    point[axis] = edge[axis] + fraction * lengthOf(edge)
    next = placeFixture(next, kind, edge, point, lengthOf(s)) ?? next
  }
  if (d.entry) restore('entry', d.entry)
  d.windows.forEach(s => restore('window', s))
  return next
}
