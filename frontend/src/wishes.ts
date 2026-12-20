import type { Furniture, Wish, WishType } from './types'

export const WISH_TYPES: { type: WishType; label: string; items: 1 | 2 }[] = [
  { type: 'near_window', label: 'У окна', items: 1 },
  { type: 'same_room', label: 'В одной комнате', items: 2 },
  { type: 'separate', label: 'В разных комнатах', items: 2 },
  { type: 'exclusive_room', label: 'Отдельная комната', items: 2 },
]

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)

/** Пожелание обычными словами: «Письменный стол у окна». */
export function describeWish(w: Wish, furniture: Furniture[]): string {
  const n = (id: string) => furniture.find(f => f.id === id)?.name ?? `предмет ${id}`
  const [a, b] = w.items
  switch (w.type) {
    case 'near_window': return `${n(a)} у окна`
    case 'same_room': return `${n(a)} и ${lower(n(b))} в одной комнате`
    case 'separate': return `${n(a)} и ${lower(n(b))} в разных комнатах`
    case 'exclusive_room': return `${w.items.map((id, i) => (i ? lower(n(id)) : n(id))).join(' и ')} — отдельная комната`
    default: return `${w.type}: ${w.items.join(', ')}`
  }
}
