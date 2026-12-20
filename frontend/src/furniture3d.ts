import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

/**
 * Процедурные модели мебели в духе архитектурного макета.
 * Локальные оси: ширина по X, глубина по Z, спинка у -Z, низ на y=0. Единицы — метры.
 */

const mat = (color: string, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0, ...opts })

export const M = {
  wood: mat('#d6b485'),
  woodDark: mat('#a97c50'),
  woodLight: mat('#e8d3b0'),
  foam: mat('#fbfbf8', { roughness: 0.9 }),
  linen: mat('#e9e4da', { roughness: 0.95 }),
  blanket: mat('#7f94b8', { roughness: 0.95 }),
  fabric: mat('#8c9a8a', { roughness: 0.95 }),
  fabricWarm: mat('#c8876a', { roughness: 0.95 }),
  ink: mat('#26292c', { roughness: 0.5 }),
  metal: mat('#9aa1a6', { roughness: 0.35, metalness: 0.6 }),
  screen: mat('#1c2a3a', { roughness: 0.2, emissive: new THREE.Color('#2747e8'), emissiveIntensity: 0.15 }),
  white: mat('#f4f4f0', { roughness: 0.6 }),
  plant: mat('#5f8a5a', { roughness: 0.9 }),
}

function box(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0, r = 0.012) {
  const radius = Math.min(r, w / 2.2, h / 2.2, d / 2.2)
  const g = radius > 0.002 ? new RoundedBoxGeometry(w, h, d, 2, radius) : new THREE.BoxGeometry(w, h, d)
  const mesh = new THREE.Mesh(g, m)
  mesh.position.set(x, y + h / 2, z)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

function legs(g: THREE.Group, w: number, d: number, h: number, inset: number, m: THREE.Material, t = 0.04) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1])
    g.add(box(t, h, t, m, sx * (w / 2 - inset), 0, sz * (d / 2 - inset), 0.006))
}

type Builder = (w: number, d: number) => THREE.Group

const bed: Builder = (w, d) => {
  const g = new THREE.Group()
  g.add(box(w, 0.28, d, M.wood, 0, 0, 0, 0.02))
  g.add(box(w - 0.04, 0.2, d - 0.08, M.foam, 0, 0.28, 0.02, 0.05))
  g.add(box(w, 0.9, 0.06, M.woodDark, 0, 0, -d / 2 + 0.03, 0.02))
  const pillows = w >= 1.2 ? 2 : 1
  const pw = (w - 0.12) / pillows - 0.04
  for (let i = 0; i < pillows; i++)
    g.add(box(pw, 0.12, 0.38, M.linen, -w / 2 + 0.08 + pw / 2 + i * (pw + 0.04), 0.48, -d / 2 + 0.3, 0.05))
  g.add(box(w - 0.02, 0.06, d * 0.58, M.blanket, 0, 0.47, d / 2 - d * 0.29 - 0.03, 0.03))
  return g
}

const desk: Builder = (w, d) => {
  const g = new THREE.Group()
  g.add(box(w, 0.035, d, M.woodLight, 0, 0.72, 0, 0.008))
  legs(g, w, d, 0.72, 0.04, M.ink, 0.03)
  if (w >= 0.8) {
    g.add(box(0.5, 0.3, 0.02, M.screen, -w * 0.1, 0.8, -d / 2 + 0.12, 0.006))
    g.add(box(0.06, 0.08, 0.06, M.ink, -w * 0.1, 0.755, -d / 2 + 0.12, 0.004))
    g.add(box(0.4, 0.012, 0.14, M.white, -w * 0.1, 0.755, d / 2 - 0.15, 0.004))
  }
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.04, 16), M.ink)
  lamp.position.set(w / 2 - 0.14, 0.775, -d / 2 + 0.14)
  g.add(lamp)
  return g
}

const diningTable: Builder = (w, d) => {
  const g = new THREE.Group()
  g.add(box(w, 0.04, d, M.wood, 0, 0.72, 0, 0.01))
  legs(g, w, d, 0.72, 0.08, M.woodDark, 0.05)
  const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.16, 16), M.white)
  vase.position.set(0, 0.84, 0)
  vase.castShadow = true
  g.add(vase)
  const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.09, 0), M.plant)
  leaf.position.set(0, 0.97, 0)
  leaf.castShadow = true
  g.add(leaf)
  return g
}

const wardrobe: Builder = (w, d) => {
  const g = new THREE.Group()
  const h = 2.0
  g.add(box(w, h, d, M.foam, 0, 0, 0, 0.015))
  const doors = Math.max(2, Math.round(w / 0.5))
  const dw = w / doors
  for (let i = 1; i < doors; i++) g.add(box(0.008, h - 0.1, 0.01, M.ink, -w / 2 + i * dw, 0.05, d / 2 + 0.002, 0))
  for (let i = 0; i < doors; i++) {
    const x = -w / 2 + (i + 0.5) * dw + (i % 2 ? -1 : 1) * (dw / 2 - 0.05)
    g.add(box(0.015, 0.22, 0.02, M.metal, x, 0.95, d / 2 + 0.01, 0.005))
  }
  g.add(box(w, 0.06, d, M.woodLight, 0, 0, 0, 0.004))
  return g
}

const armchair: Builder = (w, d) => {
  const g = new THREE.Group()
  const arm = Math.min(0.14, w * 0.18)
  g.add(box(w - arm * 2, 0.4, d - 0.16, M.fabricWarm, 0, 0, 0.06, 0.05))
  g.add(box(w, 0.8, 0.18, M.fabricWarm, 0, 0, -d / 2 + 0.09, 0.06))
  for (const s of [-1, 1]) g.add(box(arm, 0.58, d, M.fabricWarm, s * (w / 2 - arm / 2), 0, 0, 0.05))
  g.add(box(w - arm * 2 - 0.02, 0.1, d - 0.22, M.linen, 0, 0.4, 0.07, 0.04))
  return g
}

const sofa: Builder = (w, d) => {
  const g = new THREE.Group()
  const arm = 0.18
  g.add(box(w, 0.22, d, M.fabric, 0, 0.06, 0, 0.04))
  g.add(box(w, 0.72, 0.2, M.fabric, 0, 0.06, -d / 2 + 0.1, 0.06))
  for (const s of [-1, 1]) g.add(box(arm, 0.56, d, M.fabric, s * (w / 2 - arm / 2), 0.06, 0, 0.06))
  const n = w > 1.7 ? 3 : 2
  const cw = (w - arm * 2) / n
  for (let i = 0; i < n; i++)
    g.add(box(cw - 0.02, 0.14, d - 0.26, M.linen, -w / 2 + arm + cw * (i + 0.5), 0.28, 0.06, 0.05))
  for (const s of [-1, 1]) g.add(box(0.06, 0.06, 0.06, M.ink, s * (w / 2 - 0.08), 0, d / 2 - 0.08, 0.01))
  return g
}

const BOOKS = ['#2747e8', '#e2412b', '#e8c25a', '#5f8a5a', '#26292c', '#d9d4c7', '#8c6bb1']
const shelving: Builder = (w, d) => {
  const g = new THREE.Group()
  const h = 1.8, t = 0.025
  for (const s of [-1, 1]) g.add(box(t, h, d, M.wood, s * (w / 2 - t / 2), 0, 0, 0.004))
  const shelves = 5
  let seed = Math.round(w * 1000 + d * 37)
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280)
  for (let i = 0; i < shelves; i++) {
    const y = i * (h - t) / (shelves - 1)
    g.add(box(w - t * 2, t, d, M.wood, 0, y, 0, 0.003))
    if (i === shelves - 1) break
    let x = -w / 2 + t + 0.02
    while (x < w / 2 - t - 0.06) {
      const bw = 0.025 + rnd() * 0.035, bh = 0.18 + rnd() * 0.16
      if (rnd() > 0.15) {
        const b = box(bw, bh, d * 0.75, mat(BOOKS[Math.floor(rnd() * BOOKS.length)]), x + bw / 2, y + t, 0, 0.003)
        g.add(b)
      }
      x += bw + 0.004
    }
  }
  return g
}

const dresser = (h: number): Builder => (w, d) => {
  const g = new THREE.Group()
  g.add(box(w, h, d, M.woodLight, 0, 0.04, 0, 0.012))
  const rows = Math.max(1, Math.round(h / 0.26))
  const rh = (h - 0.04) / rows
  for (let i = 1; i < rows; i++) g.add(box(w - 0.04, 0.006, 0.01, M.woodDark, 0, 0.04 + i * rh, d / 2 + 0.003, 0))
  for (let i = 0; i < rows; i++) g.add(box(0.12, 0.018, 0.02, M.metal, 0, 0.04 + (i + 0.5) * rh, d / 2 + 0.008, 0.004))
  legs(g, w, d, 0.04, 0.04, M.ink, 0.03)
  return g
}

const piano: Builder = (w, d) => {
  const g = new THREE.Group()
  g.add(box(w, 1.25, d * 0.55, M.ink, 0, 0, -d / 2 + d * 0.275, 0.015))
  g.add(box(w, 0.06, d * 0.45, M.ink, 0, 0.7, d / 2 - d * 0.225, 0.008))
  g.add(box(w - 0.12, 0.022, d * 0.22, M.white, 0, 0.76, -d / 2 + d * 0.55 + d * 0.11, 0.003))
  const keys = Math.floor((w - 0.14) / 0.04)
  for (let i = 0; i < keys; i++) {
    if ([1, 2, 4, 5, 6].includes(i % 7))
      g.add(box(0.014, 0.014, d * 0.12, M.ink, -w / 2 + 0.08 + i * 0.04, 0.782, -d / 2 + d * 0.55 + d * 0.06, 0))
  }
  for (const s of [-1, 1]) g.add(box(0.05, 0.7, 0.05, M.ink, s * (w / 2 - 0.05), 0, d / 2 - 0.05, 0.008))
  return g
}

const generic: Builder = (w, d) => {
  const g = new THREE.Group()
  g.add(box(w, 0.6, d, M.woodLight, 0, 0, 0, 0.03))
  return g
}

const RULES: [RegExp, Builder][] = [
  [/кроват|bed|диван-кроват/i, bed],
  [/обеден|кухон|dining/i, diningTable],
  [/стол|desk|table/i, desk],
  [/шкаф|гардероб|wardrobe/i, wardrobe],
  [/кресл|armchair|chair/i, armchair],
  [/диван|софа|sofa|couch/i, sofa],
  [/стеллаж|полк|книж|shelf|rack/i, shelving],
  [/комод|dresser/i, dresser(0.82)],
  [/тумб|nightstand/i, dresser(0.5)],
  [/пианино|рояль|piano/i, piano],
]

export function kindOf(name: string): string {
  const i = RULES.findIndex(([re]) => re.test(name))
  return ['bed', 'dining', 'desk', 'wardrobe', 'armchair', 'sofa', 'shelving', 'dresser', 'nightstand', 'piano'][i] ?? 'generic'
}

/** Модель по названию предмета; размеры в см. */
export function buildFurniture(name: string, sizeCm: [number, number]): THREE.Group {
  const [w, d] = [sizeCm[0] / 100, sizeCm[1] / 100]
  const builder = RULES.find(([re]) => re.test(name))?.[1] ?? generic
  const g = builder(w, d)
  g.traverse(o => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true } })
  return g
}
