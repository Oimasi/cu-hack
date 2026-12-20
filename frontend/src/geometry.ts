import type { Apartment, Furniture, Placed, Plan, Pt, RemodelPlan, Seg, Variant } from './types'

export const GRID = 10

export interface Box { x: number; y: number; w: number; h: number }

export function bbox(outline: Pt[]): Box {
  const xs = outline.map(p => p[0]), ys = outline.map(p => p[1])
  const x = Math.min(...xs), y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

/** Прямоугольник SVG в сантиметрах, ось Y направлена вниз. */
export function planViewBox(box: Box, margin = 90): Box {
  return {
    x: box.x - margin, y: -box.y - box.h - margin,
    w: box.w + 2 * margin, h: box.h + 2 * margin,
  }
}

export function footprint(f: Furniture, p: Placed): Box {
  const turned = p.angle === 90 || p.angle === 270
  return { x: p.x, y: p.y, w: turned ? f.size[1] : f.size[0], h: turned ? f.size[0] : f.size[1] }
}

export function signedArea(outline: Pt[]): number {
  let s = 0
  for (let i = 0; i < outline.length; i++) {
    const [x1, y1] = outline[i], [x2, y2] = outline[(i + 1) % outline.length]
    s += x1 * y2 - x2 * y1
  }
  return s / 2
}

export function pointInPolygon(x: number, y: number, poly: Pt[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j]
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

export interface Edge { a: Pt; b: Pt; len: number; nx: number; ny: number }

/** Рёбра контура с внешней нормалью (контур может прийти в любом направлении). */
export function outlineEdges(outline: Pt[]): Edge[] {
  const ccw = signedArea(outline) > 0
  return outline.map((a, i) => {
    const b = outline[(i + 1) % outline.length]
    const dx = b[0] - a[0], dy = b[1] - a[1]
    const len = Math.hypot(dx, dy)
    const s = ccw ? 1 : -1
    return { a, b, len, nx: (s * dy) / len, ny: (-s * dx) / len }
  })
}

export type WallStatus = 'keep' | 'removed' | 'added'
export interface ShownWall {
  key: string
  id: string
  line: Seg
  door: Seg | null
  loadBearing: boolean
  status: WallStatus
}

/** Стены для показа варианта: удалённые остаются как призраки. */
export function wallsFor(apt: Apartment, variant: Variant, plan?: Plan | null): ShownWall[] {
  const remodel = variant === 'remodel' && plan && 'remove' in plan ? (plan as RemodelPlan) : null
  const removed = new Set(remodel?.remove ?? [])
  const walls: ShownWall[] = apt.walls.map(w => ({
    key: w.id, id: w.id, line: w.line, door: w.door, loadBearing: w.load_bearing,
    status: removed.has(w.id) ? 'removed' : 'keep',
  }))
  remodel?.add.forEach((w, i) => walls.push({
    key: `new${i}`, id: `новая ${i + 1}`, line: w.line, door: w.door, loadBearing: false, status: 'added',
  }))
  return walls
}

/** Сплошные куски стены без проёма. */
export function solidParts(line: Seg, door: Seg | null): Seg[] {
  if (!door) return [line]
  const [x1, y1, x2, y2] = line
  const vertical = x1 === x2
  const parts: Seg[] = []
  if (vertical) {
    if (door[1] > y1) parts.push([x1, y1, x1, door[1]])
    if (door[3] < y2) parts.push([x1, door[3], x1, y2])
  } else {
    if (door[0] > x1) parts.push([x1, y1, door[0], y1])
    if (door[2] < x2) parts.push([door[2], y1, x2, y1])
  }
  return parts
}

export interface Room { id: number; cells: number; area: number; label: Pt; cellList: number[] }
export interface RoomMap { box: Box; cols: number; rows: number; grid: Int16Array; rooms: Room[] }

/**
 * Комнаты по правилу FORMAT.md: двери закрыты, клетки 10 × 10 см связаны по сторонам.
 * Удалённые стены не учитываются, новые учитываются.
 */
export function computeRooms(apt: Apartment, walls: ShownWall[]): RoomMap {
  const box = bbox(apt.outline)
  const cols = Math.round(box.w / GRID), rows = Math.round(box.h / GRID)
  const grid = new Int16Array(cols * rows).fill(-2) // -2 вне квартиры, -1 не размечена
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++)
      if (pointInPolygon(box.x + (i + 0.5) * GRID, box.y + (j + 0.5) * GRID, apt.outline)) grid[j * cols + i] = -1

  // блокировки между клетками: vBlock[j*(cols+1)+i] — вертикальная граница слева от клетки i
  const vBlock = new Uint8Array((cols + 1) * rows)
  const hBlock = new Uint8Array(cols * (rows + 1))
  for (const w of walls) {
    if (w.status === 'removed') continue
    const [x1, y1, x2, y2] = w.line // для комнат двери закрыты — блокирует вся линия
    if (x1 === x2) {
      const i = Math.round((x1 - box.x) / GRID)
      for (let y = y1; y < y2; y += GRID) {
        const j = Math.round((y - box.y) / GRID)
        if (i >= 0 && i <= cols && j >= 0 && j < rows) vBlock[j * (cols + 1) + i] = 1
      }
    } else {
      const j = Math.round((y1 - box.y) / GRID)
      for (let x = x1; x < x2; x += GRID) {
        const i = Math.round((x - box.x) / GRID)
        if (i >= 0 && i < cols && j >= 0 && j <= rows) hBlock[j * cols + i] = 1
      }
    }
  }

  const rooms: Room[] = []
  const stack: number[] = []
  for (let start = 0; start < grid.length; start++) {
    if (grid[start] !== -1) continue
    const id = rooms.length
    const cellList: number[] = []
    grid[start] = id
    stack.push(start)
    let sx = 0, sy = 0
    while (stack.length) {
      const c = stack.pop()!
      cellList.push(c)
      const i = c % cols, j = (c - i) / cols
      sx += i; sy += j
      const tryGo = (ni: number, nj: number, blocked: number) => {
        if (blocked || ni < 0 || nj < 0 || ni >= cols || nj >= rows) return
        const n = nj * cols + ni
        if (grid[n] === -1) { grid[n] = id; stack.push(n) }
      }
      tryGo(i - 1, j, vBlock[j * (cols + 1) + i])
      tryGo(i + 1, j, vBlock[j * (cols + 1) + i + 1])
      tryGo(i, j - 1, hBlock[j * cols + i])
      tryGo(i, j + 1, hBlock[(j + 1) * cols + i])
    }
    // подпись — клетка комнаты, ближайшая к центру масс и дальше всего от краёв
    const cx = sx / cellList.length, cy = sy / cellList.length
    let best = cellList[0], bestD = Infinity
    for (const c of cellList) {
      const i = c % cols, j = (c - i) / cols
      const d = (i - cx) ** 2 + (j - cy) ** 2
      if (d < bestD) { bestD = d; best = c }
    }
    const bi = best % cols, bj = (best - bi) / cols
    rooms.push({
      id, cells: cellList.length, area: cellList.length * GRID * GRID / 10000,
      label: [box.x + (bi + 0.5) * GRID, box.y + (bj + 0.5) * GRID], cellList,
    })
  }
  return { box, cols, rows, grid, rooms }
}

export function roomAt(map: RoomMap, x: number, y: number): number {
  const i = Math.floor((x - map.box.x) / GRID), j = Math.floor((y - map.box.y) / GRID)
  if (i < 0 || j < 0 || i >= map.cols || j >= map.rows) return -1
  return map.grid[j * map.cols + i]
}

export const snap = (v: number) => Math.round(v / GRID) * GRID

export function totalArea(apt: Apartment): number {
  return Math.abs(signedArea(apt.outline)) / 10000
}

export const fmtArea = (m2: number) => m2.toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + ' м²'
export const fmtLen = (cm: number) => (cm / 100).toLocaleString('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 2 })

/** Повернуть на 90° вокруг центра, сохраняя сетку. */
export function rotated(f: Furniture, p: Placed): Placed {
  const fp = footprint(f, p)
  const cx = fp.x + fp.w / 2, cy = fp.y + fp.h / 2
  const angle = ((p.angle + 90) % 360) as Placed['angle']
  return { ...p, angle, x: snap(cx - fp.h / 2), y: snap(cy - fp.w / 2) }
}
