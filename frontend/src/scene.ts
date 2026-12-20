import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js'
import { CATALOG } from './catalog'
import { buildFurniture, kindOf, M } from './furniture3d'
import {
  bbox, computeRooms, fmtArea, footprint, outlineEdges, pointInPolygon, roomAt, GRID, snap, solidParts, wallsFor,
  type Box, type ShownWall,
} from './geometry'
import type { Apartment, Furniture, Placed, Plan, Pt, RemodelPlan, Seg, Variant } from './types'

export interface ScenePlans { base: Plan | null; remodel: Plan | null }

export interface WalkPose { x: number; y: number; yaw: number }
export interface WalkState { locked: boolean; holding: string; aim: string; blocked: boolean; message: string }
type ViewBackup = { pos: THREE.Vector3; target: THREE.Vector3; wallH: number }

const FULL_H = 2.7
const CUT_H = 1.25
const OUTER_T = 0.14
const INNER_T = 0.1
const finishes = new Set([M.wood, M.woodLight, M.woodDark, M.foam, M.fabric, M.fabricWarm, M.blanket])

const COLORS = {
  paper: 0xe9ebe6,
  board: 0xfbfbf8,
  bearing: 0x3b4146,
  partition: 0xf3f2ee,
  added: 0x2747e8,
  removed: 0xe2412b,
  glass: 0x9cc6ea,
}
// оттенки досок: дуб, светлый ясень, орех, беленый дуб
const WOODS: [number, number, number][] = [[205, 168, 120], [222, 196, 156], [176, 132, 92], [214, 204, 186]]
const RUGS = [['#c9cfc6', '#8c9a8a'], ['#d9c9b4', '#a97c50'], ['#c7cbd6', '#7f94b8']]

type Tween = { start: number; dur: number; update: (k: number) => void; done?: () => void }
const easeOut = (k: number) => 1 - Math.pow(1 - k, 3)
const easeInOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2)
const easeBack = (k: number) => { const c = 1.5; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2) }

interface ItemObj {
  id: string
  group: THREE.Group
  model: THREE.Group
  decal: THREE.Mesh
  materials: THREE.MeshStandardMaterial[]
  w: number
  d: number
  pose: { x: number; z: number; rot: number; visible: number }
}

interface WallObj { key: string; group: THREE.Group; height: Record<Variant, number>; status: ShownWall['status']; ghost?: THREE.Mesh }

export class MaquetteScene {
  readonly renderer: THREE.WebGLRenderer
  private labels: CSS2DRenderer
  private scene = new THREE.Scene()
  private camera: THREE.PerspectiveCamera
  private topCamera = new THREE.OrthographicCamera()
  private topBox?: Box
  private orbitWallH = CUT_H
  private itemColors = new Map<string, string>()
  private controls: OrbitControls
  private root = new THREE.Group()
  private shell = new THREE.Group()
  private items = new Map<string, ItemObj>()
  private walls: WallObj[] = []
  private floor?: THREE.Mesh
  private roomLabels: CSS2DObject[] = []
  private tweens: Tween[] = []
  private raf = 0
  private sized = false
  private resizeObs: ResizeObserver
  private apt: Apartment | null = null
  private plans: ScenePlans = { base: null, remodel: null }
  private box: Box = { x: 0, y: 0, w: 600, h: 400 }
  private variant: Variant = 'base'
  private wallH = CUT_H
  private highlights = new Set<string>()
  private selectedId = ''
  private drag: { id: string; ox: number; oy: number; moved: boolean; sx: number; sy: number } | null = null
  private raycaster = new THREE.Raycaster()
  private reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  private walk: {
    plc: PointerLockControls; keys: Set<string>; saved: ViewBackup; off: () => void
    dragLook: boolean; tapAt: number; last: number; velocity: THREE.Vector2; eye: number; height: number; rise: number
    holding: string; angle: Placed['angle']; blocked: boolean; aim: string
    message: string; messageUntil: number; guides: ReturnType<MaquetteScene['makeGuides']>
  } | null = null
  private lastPose = -Infinity
  private touring = false
  private occluders: { obj: THREE.Object3D; mats: THREE.MeshStandardMaterial[]; fade: number }[] = []
  private look: (WalkPose & { pitch: number; saved: ViewBackup }) | null = null
  private person?: THREE.Group
  private placing = false
  private joy = { x: 0, y: 0 }
  private touchLook: { id: number; x: number; y: number } | null = null
  readonly coarse = matchMedia('(pointer: coarse)').matches
  onPersonPlaced: (x: number, y: number) => void = () => {}
  onLookState: (on: boolean) => void = () => {}
  editable = true
  onWalkState: (s: WalkState) => void = () => {}
  onWalkPose: (pose: WalkPose) => void = () => {}
  onPlaceNew: (item: Furniture, placed: Placed) => void = () => {}
  onWalkExit: () => void = () => {}
  onTourEnd: () => void = () => {}
  onSelect: (id: string) => void = () => {}
  onMove: (p: Placed) => void = () => {}

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    host.appendChild(this.renderer.domElement)
    this.renderer.domElement.style.touchAction = 'none'

    this.labels = new CSS2DRenderer()
    Object.assign(this.labels.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none' })
    host.appendChild(this.labels.domElement)

    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    this.scene.environmentIntensity = 0.55

    this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 200)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08
    this.controls.maxPolarAngle = Math.PI * 0.46
    this.controls.minDistance = 3
    this.controls.maxDistance = 40

    const hemi = new THREE.HemisphereLight(0xffffff, 0xd9d4c7, 0.9)
    this.scene.add(hemi)
    const sun = new THREE.DirectionalLight(0xfff4e2, 2.3)
    sun.position.set(-6, 12, 7)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.camera.left = sun.shadow.camera.bottom = -9
    sun.shadow.camera.right = sun.shadow.camera.top = 9
    sun.shadow.bias = -0.0004
    sun.shadow.normalBias = 0.02
    sun.shadow.radius = 4
    this.scene.add(sun)

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ opacity: 0.13 }))
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -0.16
    ground.receiveShadow = true
    this.scene.add(ground)

    this.root.add(this.shell)
    this.scene.add(this.root)

    this.resizeObs = new ResizeObserver(() => this.resize())
    this.resizeObs.observe(host)
    this.resize()
    this.bindPointer()
  }

  // ---------- публичное API ----------

  setApartment(apt: Apartment, plans: ScenePlans, variant: Variant, assemble: boolean) {
    this.apt = apt
    this.plans = plans
    this.variant = variant
    this.box = bbox(apt.outline)
    this.tweens = []
    this.stopLook(); this.stopWalk(); this.stopTour()
    this.person?.removeFromParent()
    this.person = undefined
    this.buildShell()
    this.buildItems()
    this.fitCamera(assemble)
    if (assemble && !this.reduced) this.assemble()
    else this.applyVariant(false)
  }

  /** Новые позиции мебели или новый состав. Стены перестраиваются, если изменился remodel. */
  updatePlans(plans: ScenePlans, apt: Apartment) {
    const wallsChanged = JSON.stringify(wallSig(this.plans.remodel)) !== JSON.stringify(wallSig(plans.remodel))
      || JSON.stringify(apt.walls) !== JSON.stringify(this.apt?.walls)
    let furnChanged = JSON.stringify(apt.furniture) !== JSON.stringify(this.apt?.furniture)
    // При замене ID сохраняется. Сравниваем с габаритами построенной модели,
    // поскольку реактивный предмет в предыдущем снимке уже мог измениться.
    for (const f of apt.furniture) {
      const it = this.items.get(f.id)
      if (!it || (it.w === f.size[0] && it.d === f.size[1])) continue
      this.clearGroup(it.group)
      it.group.removeFromParent()
      this.items.delete(f.id)
      furnChanged = true
    }
    this.apt = apt
    this.plans = plans
    if (wallsChanged) this.buildShell()
    if (furnChanged) this.buildItems()
    this.applyVariant(!this.drag && !this.walk?.holding, !!this.drag || !!this.walk?.holding)
  }

  setVariant(v: Variant) {
    if (v === this.variant) return
    this.variant = v
    this.applyVariant(true)
  }

  setWallMode(full: boolean) {
    this.wallH = full ? FULL_H : CUT_H
    if (this.apt) { this.buildShell(); this.applyVariant(false) }
  }

  setTopView(on: boolean, viewBox?: Box) {
    if (on && viewBox) {
      if (!this.topBox) {
        for (const tw of this.tweens) { tw.update(1); tw.done?.() }
        this.tweens = []
        this.orbitWallH = this.wallH
        this.placing = false
        this.controls.enabled = false
        this.labels.domElement.style.display = 'none'
        if (this.person) this.person.visible = false
        this.setWallMode(true)
      }
      this.topBox = viewBox
      // SVG xMidYMid meet. Оси SVG X и Y соответствуют мировым X и Z.
      const { x, y, w, h } = viewBox
      const aspect = this.camera.aspect
      const halfW = Math.max(w, h * aspect) / 200
      const cam = this.topCamera
      cam.left = -halfW
      cam.right = halfW
      cam.top = halfW / aspect
      cam.bottom = -cam.top
      cam.position.set(this.wx(x + w / 2), 20, this.wz(-y - h / 2))
      cam.rotation.x = -Math.PI / 2
      cam.updateProjectionMatrix()
      cam.updateMatrixWorld()
    } else if (this.topBox) {
      this.topBox = undefined
      this.controls.enabled = true
      this.labels.domElement.style.display = ''
      if (this.person) this.person.visible = true
      this.setWallMode(this.orbitWallH === FULL_H)
    }
  }

  /** Центр модели в CSS-пикселях относительно окна браузера. */
  screenPos(id: string) {
    const it = this.items.get(id)
    if (!it?.group.visible) return null
    const camera = this.topBox ? this.topCamera : this.camera
    const center = new THREE.Box3().setFromObject(it.model).getCenter(new THREE.Vector3()).project(camera)
    if (Math.max(Math.abs(center.x), Math.abs(center.y), Math.abs(center.z)) > 1) return null
    const r = this.renderer.domElement.getBoundingClientRect()
    return { x: r.left + (1 + center.x) * r.width / 2, y: r.top + (1 - center.y) * r.height / 2 }
  }

  setItemColor(id: string, hex: string) {
    if (!/^#[\da-f]{6}$/i.test(hex)) return
    this.itemColors.set(id, hex)
    for (const m of this.items.get(id)?.materials ?? []) {
      if (m.userData.finish) m.color.set(hex)
    }
  }

  setHighlights(ids: string[], selected: string) {
    this.highlights = new Set(ids)
    this.selectedId = selected
  }

  setAutoRotate(on: boolean) {
    this.controls.autoRotate = on
    this.controls.autoRotateSpeed = 0.6
  }

  snapshot(): string {
    this.renderer.render(this.scene, this.camera)
    return this.renderer.domElement.toDataURL('image/png')
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.resizeObs.disconnect()
    this.controls.dispose()
    this.clearGroup(this.shell)
    this.items.forEach(i => this.clearGroup(i.group))
    this.scene.environment?.dispose()
    this.renderer.dispose()
    // освобождаем контекст сразу: браузер держит не больше ~16 живых WebGL-контекстов
    this.renderer.forceContextLoss()
    this.renderer.domElement.remove()
    this.labels.domElement.remove()
  }

  // ---------- координаты ----------

  private wx(x: number) { return (x - (this.box.x + this.box.w / 2)) / 100 }
  private wz(y: number) { return -(y - (this.box.y + this.box.h / 2)) / 100 }
  private px(wx: number) { return wx * 100 + this.box.x + this.box.w / 2 }
  private py(wz: number) { return -wz * 100 + this.box.y + this.box.h / 2 }

  // ---------- построение ----------

  private clearGroup(g: THREE.Object3D) {
    g.traverse(o => {
      const m = o as THREE.Mesh
      if (m.geometry) m.geometry.dispose()
      const mat = m.material as THREE.Material | THREE.Material[] | undefined
      if (Array.isArray(mat)) mat.forEach(x => x.dispose())
      else if (mat && !(mat as unknown as { shared?: boolean }).shared) mat.dispose?.()
    })
    g.clear()
  }

  private buildShell() {
    const apt = this.apt!
    this.roomLabels.forEach(l => l.removeFromParent())
    this.roomLabels = []
    this.clearGroup(this.shell)

    // основание макета
    const shape = new THREE.Shape(apt.outline.map(([x, y]) => new THREE.Vector2(this.wx(x), -this.wz(y))))
    const slabGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: false })
    slabGeo.rotateX(-Math.PI / 2)
    slabGeo.translate(0, -0.16, 0)
    const slab = new THREE.Mesh(slabGeo, new THREE.MeshStandardMaterial({ color: COLORS.board, roughness: 0.92 }))
    slab.receiveShadow = true
    slab.castShadow = true
    slab.name = 'slab'
    this.shell.add(slab)

    // пол с комнатами — текстура
    const floorGeo = new THREE.PlaneGeometry(this.box.w / 100, this.box.h / 100)
    floorGeo.rotateX(-Math.PI / 2)
    const floor = new THREE.Mesh(floorGeo, new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.85 }))
    floor.position.y = 0.002
    floor.receiveShadow = true
    floor.name = 'floor'
    this.floor = floor
    this.shell.add(floor)

    // наружные стены с окнами и входом
    const outer = new THREE.Group()
    outer.name = 'outer'
    const edges = outlineEdges(apt.outline)
    const baseWallMat = new THREE.MeshStandardMaterial({ color: COLORS.board, roughness: 0.9, transparent: true })
    this.occluders = []
    const glassMat = new THREE.MeshPhysicalMaterial({ color: COLORS.glass, transparent: true, opacity: 0.45, roughness: 0.05, transmission: 0.3 })
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x2747e8, roughness: 0.5 })
    const skirtMat = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.6 })
    edges.forEach((e, idx) => {
      const g = new THREE.Group()
      g.userData.order = idx
      const wallMat = baseWallMat.clone()
      this.occluders.push({ obj: g, mats: [wallMat], fade: 1 })
      const len = e.len
      const ux = (e.b[0] - e.a[0]) / len, uy = (e.b[1] - e.a[1]) / len
      const openings: { t0: number; t1: number; kind: 'window' | 'entry' }[] = []
      const onEdge = (s: Seg, kind: 'window' | 'entry') => {
        const p = [[s[0], s[1]], [s[2], s[3]]].map(([x, y]) => {
          const t = (x - e.a[0]) * ux + (y - e.a[1]) * uy
          const off = Math.abs((x - e.a[0]) * -uy + (y - e.a[1]) * ux)
          return { t, off }
        })
        if (p.every(q => q.off < 1 && q.t >= -1 && q.t <= len + 1))
          openings.push({ t0: Math.min(p[0].t, p[1].t), t1: Math.max(p[0].t, p[1].t), kind })
      }
      apt.windows.forEach(w => onEdge(w, 'window'))
      onEdge(apt.entry, 'entry')
      openings.sort((a, b) => a.t0 - b.t0)

      const H = this.wallH
      const piece = (t0: number, t1: number, y0: number, y1: number, m: THREE.Material, thick = OUTER_T) => {
        if (t1 - t0 < 0.5 || y1 - y0 < 0.005) return
        const L = (t1 - t0) / 100
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(L, y1 - y0, thick), m)
        const mid = (t0 + t1) / 2
        const cx = e.a[0] + ux * mid + e.nx * OUTER_T * 50, cy = e.a[1] + uy * mid + e.ny * OUTER_T * 50
        mesh.position.set(this.wx(cx), y0 + (y1 - y0) / 2, this.wz(cy))
        mesh.rotation.y = Math.atan2(uy, ux)
        mesh.castShadow = mesh.receiveShadow = true
        g.add(mesh)
      }
      let t = -OUTER_T * 100
      for (const o of openings) {
        piece(t, o.t0, 0, H, wallMat)
        if (o.kind === 'window') {
          const sill = Math.min(0.85, H * 0.55), top = Math.min(2.3, H)
          piece(o.t0, o.t1, 0, sill, wallMat)
          piece(o.t0, o.t1, sill, top, glassMat, 0.02)
          piece(o.t0, o.t1, sill - 0.03, sill, frameMat, OUTER_T + 0.04)
          if (H > top) piece(o.t0, o.t1, top, H, wallMat)
        } else if (H > 2.1) piece(o.t0, o.t1, 2.1, H, wallMat)
        t = o.t1
      }
      piece(t, len + OUTER_T * 100, 0, H, wallMat)
      // плинтус по внутренней стороне, с разрывом у входа
      let b0 = 0
      const skirt = (t0: number, t1: number) => {
        if (t1 - t0 < 5) return
        const mesh = new THREE.Mesh(new THREE.BoxGeometry((t1 - t0) / 100, 0.07, 0.018), skirtMat)
        const mid = (t0 + t1) / 2
        mesh.position.set(this.wx(e.a[0] + ux * mid - e.nx * 0.9), 0.035, this.wz(e.a[1] + uy * mid - e.ny * 0.9))
        mesh.rotation.y = Math.atan2(uy, ux)
        mesh.receiveShadow = true
        g.add(mesh)
      }
      for (const o of openings) if (o.kind === 'entry') { skirt(b0, o.t0); b0 = o.t1 }
      skirt(b0, len)
      outer.add(g)
    })
    this.shell.add(outer)

    // коврик у входа
    const [ex1, ey1, ex2, ey2] = apt.entry
    const entryEdge = edges.find(e => {
      const minX = Math.min(e.a[0], e.b[0]), maxX = Math.max(e.a[0], e.b[0])
      const minY = Math.min(e.a[1], e.b[1]), maxY = Math.max(e.a[1], e.b[1])
      return ex1 >= minX && ex2 <= maxX && ey1 >= minY && ey2 <= maxY && (e.a[0] === e.b[0] ? ex1 === ex2 : ey1 === ey2)
    })
    if (entryEdge) {
      const mat = new THREE.Mesh(
        new THREE.PlaneGeometry(Math.max(Math.abs(ex2 - ex1), 10) / 100 + 0.1, 0.5),
        new THREE.MeshStandardMaterial({ color: 0x2747e8, roughness: 1 }),
      )
      mat.rotation.x = -Math.PI / 2
      mat.rotation.z = ex1 === ex2 ? Math.PI / 2 : 0
      const cx = (ex1 + ex2) / 2 + entryEdge.nx * 45, cy = (ey1 + ey2) / 2 + entryEdge.ny * 45
      mat.position.set(this.wx(cx), -0.155, this.wz(cy))
      const tag = document.createElement('div')
      tag.className = 'scene-tag scene-tag--entry'
      tag.textContent = 'Вход'
      const label = new CSS2DObject(tag)
      label.position.set(this.wx(cx + entryEdge.nx * 30), 0.05, this.wz(cy + entryEdge.ny * 30))
      this.shell.add(mat, label)
      this.roomLabels.push(label)
    }

    // внутренние стены: объединение исходных и новых
    this.walls = []
    const remodelWalls = wallsFor(apt, 'remodel', this.plans.remodel)
    for (const w of remodelWalls) {
      const g = new THREE.Group()
      const color = w.status === 'added' ? 0xe4e9ff : w.loadBearing ? COLORS.bearing : COLORS.partition
      const m = new THREE.MeshStandardMaterial({
        color, roughness: 0.85, transparent: true,
        emissive: w.status === 'added' ? new THREE.Color(COLORS.added) : new THREE.Color(0),
        emissiveIntensity: w.status === 'added' ? 0.06 : 0,
      })
      const H = this.wallH
      const T = w.loadBearing ? INNER_T * 1.6 : INNER_T
      const addPiece = (s: Seg, y0: number, y1: number) => {
        const L = Math.hypot(s[2] - s[0], s[3] - s[1]) / 100
        if (L < 0.005) return
        const vertical = s[0] === s[2]
        const geo = new THREE.BoxGeometry(vertical ? T : L + T * 0.0, y1 - y0, vertical ? L : T)
        geo.translate(0, (y1 - y0) / 2 + y0, 0)
        const mesh = new THREE.Mesh(geo, m)
        mesh.position.set(this.wx((s[0] + s[2]) / 2), 0, this.wz((s[1] + s[3]) / 2))
        mesh.castShadow = mesh.receiveShadow = true
        g.add(mesh)
      }
      for (const s of solidParts(w.line, w.door)) addPiece(s, 0, H)
      if (w.door && H > 2.1) addPiece(w.door, 2.1, H)
      // новая перегородка: кобальтовая кромка сверху — видно, что её ставим
      if (w.status === 'added') {
        for (const sp of solidParts(w.line, w.door)) {
          const L = Math.hypot(sp[2] - sp[0], sp[3] - sp[1]) / 100
          const vertical = sp[0] === sp[2]
          const cap = new THREE.Mesh(new THREE.BoxGeometry(vertical ? T + 0.01 : L, 0.035, vertical ? L : T + 0.01), new THREE.MeshStandardMaterial({ color: COLORS.added, emissive: new THREE.Color(COLORS.added), emissiveIntensity: 0.35 }))
          cap.position.set(this.wx((sp[0] + sp[2]) / 2), H - 0.017, this.wz((sp[1] + sp[3]) / 2))
          g.add(cap)
        }
      }
      // штриховка несущей стены сверху
      if (w.loadBearing) {
        for (const s of solidParts(w.line, w.door)) {
          const L = Math.hypot(s[2] - s[0], s[3] - s[1]) / 100
          const vertical = s[0] === s[2]
          const cap = new THREE.Mesh(
            new THREE.PlaneGeometry(vertical ? T : L, vertical ? L : T),
            new THREE.MeshBasicMaterial({ map: hatchTexture(), color: 0xffffff }),
          )
          cap.rotation.x = -Math.PI / 2
          cap.position.set(this.wx((s[0] + s[2]) / 2), H + 0.002, this.wz((s[1] + s[3]) / 2))
          g.add(cap)
        }
      }
      this.occluders.push({ obj: g, mats: [m], fade: 1 })
      const wo: WallObj = {
        key: w.key, group: g, status: w.status,
        height: { base: w.status === 'added' ? 0 : 1, remodel: w.status === 'removed' ? 0 : 1 },
      }
      if (w.status === 'removed') {
        // красный след убранной стены на полу
        const [x1, y1, x2, y2] = w.line
        const vertical = x1 === x2
        const L = Math.hypot(x2 - x1, y2 - y1) / 100
        const ghost = new THREE.Mesh(
          new THREE.PlaneGeometry(vertical ? 0.08 : L, vertical ? L : 0.08),
          new THREE.MeshBasicMaterial({ color: COLORS.removed, transparent: true, opacity: 0 }),
        )
        ghost.rotation.x = -Math.PI / 2
        ghost.position.set(this.wx((x1 + x2) / 2), 0.006, this.wz((y1 + y2) / 2))
        this.shell.add(ghost)
        wo.ghost = ghost
      }
      g.scale.y = Math.max(0.0001, wo.height[this.variant])
      g.visible = g.scale.y > 0.001
      this.walls.push(wo)
      this.shell.add(g)
    }
    this.paintFloor()
  }

  private paintFloor() {
    if (!this.floor || !this.apt) return
    const apt = this.apt
    const plan = this.variant === 'remodel' ? this.plans.remodel : this.plans.base
    const walls = wallsFor(apt, this.variant, plan)
    const map = computeRooms(apt, walls)
    const k = Math.min(2, 2048 / Math.max(this.box.w, this.box.h))
    const cv = document.createElement('canvas')
    cv.width = Math.ceil(this.box.w * k)
    cv.height = Math.ceil(this.box.h * k)
    const ctx = cv.getContext('2d')!
    const cell = 10 * k
    // Пол каждой комнаты — своя порода дерева, маленькие комнаты — плитка.
    const H = cv.height
    let seed = 7
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    map.rooms.forEach(r => {
      // маска комнаты
      const mask = document.createElement('canvas')
      mask.width = cv.width; mask.height = H
      const mx = mask.getContext('2d')!
      mx.fillStyle = '#000'
      let minI = Infinity, maxI = -1, minJ = Infinity, maxJ = -1
      for (const c of r.cellList) {
        const i = c % map.cols, j = (c - i) / map.cols
        mx.fillRect(i * cell, H - (j + 1) * cell, cell + 0.6, cell + 0.6)
        minI = Math.min(minI, i); maxI = Math.max(maxI, i); minJ = Math.min(minJ, j); maxJ = Math.max(maxJ, j)
      }
      const tile = r.area < 4
      const wood = WOODS[r.id % WOODS.length]
      mx.globalCompositeOperation = 'source-atop'
      if (tile) {
        const t = 30 * k
        for (let y = 0; y < H; y += t) for (let x = 0; x < cv.width; x += t) {
          const v = 236 + Math.floor(rnd() * 8)
          mx.fillStyle = `rgb(${v},${v},${v - 4})`
          mx.fillRect(x, y, t - 1.2, t - 1.2)
        }
        mx.fillStyle = 'rgba(120,120,110,0.35)'
      } else {
        // доски 18 см, длина 90–150 см, стыки вразбежку, у каждой доски свой оттенок и волокна
        const bw = 18 * k
        for (let y = 0; y < H; y += bw) {
          let x = -rnd() * 120 * k
          while (x < cv.width) {
            const len = (90 + rnd() * 60) * k
            const j = (rnd() - 0.5) * 18
            const [cr, cg, cb] = wood
            mx.fillStyle = `rgb(${cr + j},${cg + j * 0.9},${cb + j * 0.8})`
            mx.fillRect(x, y, len - 1, bw - 1)
            mx.strokeStyle = `rgba(90,60,30,${0.05 + rnd() * 0.05})`
            mx.lineWidth = 0.8
            for (let g = 0; g < 3; g++) {
              const gy = y + bw * (0.2 + rnd() * 0.6)
              mx.beginPath(); mx.moveTo(x + 2, gy)
              mx.bezierCurveTo(x + len * 0.3, gy + (rnd() - 0.5) * 4, x + len * 0.7, gy + (rnd() - 0.5) * 4, x + len - 2, gy)
              mx.stroke()
            }
            x += len
          }
        }
        // ковёр в центре большой комнаты — мебель стоит на нём, как в жизни
        if (r.area >= 9) {
          const rw = Math.min((maxI - minI) * cell * 0.55, 240 * k), rh = Math.min((maxJ - minJ) * cell * 0.45, 170 * k)
          const cx = (r.label[0] - this.box.x) * k, cy = H - (r.label[1] - this.box.y) * k
          const rug = RUGS[r.id % RUGS.length]
          mx.fillStyle = rug[0]
          mx.beginPath(); mx.roundRect(cx - rw / 2, cy - rh / 2, rw, rh, 6 * k); mx.fill()
          mx.strokeStyle = rug[1]; mx.lineWidth = 5 * k
          mx.strokeRect(cx - rw / 2 + 10 * k, cy - rh / 2 + 10 * k, rw - 20 * k, rh - 20 * k)
          mx.lineWidth = 1.5 * k
          for (let q = 1; q < 4; q++) mx.strokeRect(cx - rw / 2 + (10 + q * 9) * k, cy - rh / 2 + (10 + q * 9) * k, rw - (20 + q * 18) * k, rh - (20 + q * 18) * k)
        }
      }
      ctx.drawImage(mask, 0, 0)
    })
    ctx.globalCompositeOperation = 'source-over'
    const tex = new THREE.CanvasTexture(cv)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 8
    const m = this.floor.material as THREE.MeshStandardMaterial
    m.map?.dispose()
    m.map = tex
    m.needsUpdate = true

    this.roomLabels.filter(l => l.element.classList.contains('scene-tag--room')).forEach(l => l.removeFromParent())
    this.roomLabels = this.roomLabels.filter(l => !l.element.classList.contains('scene-tag--room'))
    map.rooms.forEach(r => {
      if (r.area < 1) return
      const el = document.createElement('div')
      el.className = 'scene-tag scene-tag--room'
      el.textContent = fmtArea(r.area)
      el.title = 'Облететь эту комнату'
      el.addEventListener('click', () => this.focus(r.label[0], r.label[1]))
      const obj = new CSS2DObject(el)
      obj.position.set(this.wx(r.label[0]), 0.02, this.wz(r.label[1]))
      this.shell.add(obj)
      this.roomLabels.push(obj)
    })
  }

  private buildItems() {
    const apt = this.apt!
    const keep = new Set(apt.furniture.map(f => `${f.id}|${f.name}|${f.size}`))
    for (const [key, it] of this.items) {
      const f = apt.furniture.find(x => x.id === key)
      if (!f || !keep.has(`${f.id}|${f.name}|${f.size}`)) {
        this.clearGroup(it.group)
        it.group.removeFromParent()
        this.items.delete(key)
      }
    }
    for (const f of apt.furniture) {
      if (this.items.has(f.id)) continue
      const model = buildFurniture(f.name, f.size)
      const kind = kindOf(f.name)
      const materials: THREE.MeshStandardMaterial[] = []
      model.traverse(o => {
        const mesh = o as THREE.Mesh
        if (mesh.isMesh) {
          const m = (mesh.material as THREE.MeshStandardMaterial).clone()
          m.userData.finish = finishes.has(mesh.material as THREE.MeshStandardMaterial)
            || (kind === 'piano' && mesh.material === M.ink)
            || ((kind === 'armchair' || kind === 'sofa') && mesh.material === M.linen)
          mesh.material = m
          materials.push(m)
          mesh.userData.itemId = f.id
        }
      })
      const decal = new THREE.Mesh(
        new THREE.PlaneGeometry(f.size[0] / 100 + 0.06, f.size[1] / 100 + 0.06),
        new THREE.MeshBasicMaterial({ color: COLORS.added, transparent: true, opacity: 0, depthWrite: false }),
      )
      decal.rotation.x = -Math.PI / 2
      decal.position.y = 0.008
      decal.userData.itemId = f.id
      const inner = new THREE.Group()
      inner.add(model, decal)
      const group = new THREE.Group()
      group.add(inner)
      group.userData.itemId = f.id
      group.visible = false
      this.root.add(group)
      this.items.set(f.id, {
        id: f.id, group, model: inner, decal, materials, w: f.size[0], d: f.size[1],
        pose: { x: 0, z: 0, rot: 0, visible: 0 },
      })
      const color = this.itemColors.get(f.id)
      if (color) this.setItemColor(f.id, color)
    }
  }

  private targetPose(id: string, plan: Plan | null) {
    const p = plan?.items.find(i => i.id === id)
    const f = this.apt!.furniture.find(x => x.id === id)
    if (!p || !f) return null
    const fp = footprint(f, p)
    return { x: this.wx(fp.x + fp.w / 2), z: this.wz(fp.y + fp.h / 2), rot: -(p.angle * Math.PI) / 180 }
  }

  /** Перевести стены, пол и мебель в текущий вариант. */
  private applyVariant(animate: boolean, instantItems = false) {
    const v = this.variant
    const plan = v === 'remodel' ? this.plans.remodel : this.plans.base
    const now = performance.now()
    const dur = animate && !this.reduced && !this.topBox ? 1100 : 0

    this.walls.forEach((w, i) => {
      const from = w.group.scale.y, to = Math.max(0.0001, w.height[v])
      if (Math.abs(from - to) < 0.001) return
      w.group.visible = true
      this.tween(now + (to > from ? 350 : 0) + i * 60, dur * 0.8, k => {
        const e = to > from ? easeBack(k) : easeInOut(k)
        w.group.scale.y = Math.max(0.0001, from + (to - from) * e)
        if (w.ghost) (w.ghost.material as THREE.MeshBasicMaterial).opacity = v === 'remodel' ? 0.75 * k : 0.75 * (1 - k)
      }, () => { w.group.visible = w.group.scale.y > 0.002 })
    })
    this.paintFloor()

    let i = 0
    for (const it of this.items.values()) {
      const t = this.targetPose(it.id, plan)
      const from = { ...it.pose }
      if (!t) {
        if (from.visible > 0) this.tween(now, dur * 0.5, k => this.setPose(it, { ...from, visible: from.visible * (1 - k) }))
        else this.setPose(it, { ...from, visible: 0 })
        continue
      }
      if (instantItems || dur === 0 || from.visible === 0) {
        if (from.visible === 0 && dur > 0 && !instantItems) {
          this.setPose(it, { ...t, visible: 0 })
          this.tween(now + i * 50, 500, k => this.setPose(it, { ...t, visible: easeBack(k) }))
        } else this.setPose(it, { ...t, visible: 1 })
      } else {
        let dr = t.rot - from.rot
        dr = Math.atan2(Math.sin(dr), Math.cos(dr))
        const moved = Math.hypot(t.x - from.x, t.z - from.z) > 0.001 || Math.abs(dr) > 0.001
        if (moved) {
          this.tween(now + 120 + i * 70, dur, k => {
            const e = easeInOut(k)
            this.setPose(it, {
              x: from.x + (t.x - from.x) * e,
              z: from.z + (t.z - from.z) * e,
              rot: from.rot + dr * e,
              visible: 1,
            }, Math.sin(Math.PI * k) * 0.35)
          })
        }
      }
      i++
    }
  }

  private setPose(it: ItemObj, p: ItemObj['pose'], lift = 0) {
    it.pose = { ...p }
    it.group.position.set(p.x, lift, p.z)
    it.model.rotation.y = p.rot
    const s = Math.max(0.0001, p.visible)
    it.group.scale.setScalar(s)
    it.group.visible = p.visible > 0.001
  }

  /** Анимация сборки: основание, стены по очереди, затем мебель падает на места. */
  private assemble() {
    const now = performance.now()
    const slab = this.shell.getObjectByName('slab')!
    const floor = this.shell.getObjectByName('floor') as THREE.Mesh
    const outer = this.shell.getObjectByName('outer')!
    slab.scale.y = 0.001
    ;(floor.material as THREE.MeshStandardMaterial).opacity = 0
    this.tween(now, 600, k => { slab.scale.y = Math.max(0.001, easeOut(k)) })
    this.tween(now + 300, 700, k => { (floor.material as THREE.MeshStandardMaterial).opacity = k })
    outer.children.forEach((g, i) => {
      g.scale.y = 0.0001
      this.tween(now + 500 + i * 110, 700, k => { g.scale.y = Math.max(0.0001, easeBack(k)) })
    })
    const wallStart = now + 600 + outer.children.length * 110
    this.walls.forEach((w, i) => {
      const to = Math.max(0.0001, w.height[this.variant])
      w.group.scale.y = 0.0001
      w.group.visible = to > 0.001
      this.tween(wallStart + i * 140, 700, k => { w.group.scale.y = Math.max(0.0001, to * easeBack(k)) })
    })
    const plan = this.variant === 'remodel' ? this.plans.remodel : this.plans.base
    const furnStart = wallStart + this.walls.length * 140 + 300
    let i = 0
    for (const it of this.items.values()) {
      const t = this.targetPose(it.id, plan)
      if (!t) { this.setPose(it, { ...it.pose, visible: 0 }); continue }
      this.setPose(it, { ...t, visible: 0 })
      const delay = furnStart + i++ * 160
      this.tween(delay, 650, k => {
        const drop = k < 1 ? 2.4 * Math.pow(1 - k, 2) : 0
        const bounce = k > 0.75 ? Math.sin((k - 0.75) * 4 * Math.PI) * 0.04 * (1 - k) * 4 : 0
        this.setPose(it, { ...t, visible: Math.min(1, k * 3) }, drop + Math.max(0, bounce))
      })
    }
    // облёт камеры сверху на ракурс
    const end = this.camera.position.clone()
    const target = this.controls.target.clone()
    const startPos = new THREE.Vector3(target.x + 0.01, end.distanceTo(target) * 1.15, target.z + 0.01)
    this.camera.position.copy(startPos)
    this.tween(now, 2200, k => {
      const e = easeInOut(k)
      this.camera.position.lerpVectors(startPos, end, e)
      this.camera.lookAt(target)
    })
  }

  private fitCamera(fromScratch: boolean) {
    const size = Math.max(this.box.w, this.box.h) / 100
    const aspect = this.camera.aspect || 1.4
    const dist = (size * 0.56) / Math.tan((this.camera.fov * Math.PI) / 360) / Math.max(0.62, Math.min(1, aspect / 1.25)) + 1
    const target = new THREE.Vector3(0, 0, 0)
    if (fromScratch || !this.camera.position.lengthSq()) {
      this.camera.position.set(-dist * 0.35, dist * 0.78, dist * 0.62)
    } else {
      const dir = this.camera.position.clone().sub(this.controls.target).normalize()
      this.camera.position.copy(dir.multiplyScalar(dist))
    }
    this.controls.target.copy(target)
    this.controls.update()
  }

  private tween(start: number, dur: number, update: (k: number) => void, done?: () => void) {
    if (dur <= 0) { update(1); done?.(); return }
    update(0)
    this.tweens.push({ start, dur, update, done })
  }

  private tick(t: number) {
    if (this.tweens.length) {
      this.tweens = this.tweens.filter(tw => {
        if (t < tw.start) return true
        const k = Math.min(1, (t - tw.start) / tw.dur)
        tw.update(k)
        if (k >= 1) { tw.done?.(); return false }
        return true
      })
    }
    if (this.walk) this.walkTick(t)
    else if (this.look) this.applyLook()
    if (!this.topBox) this.fadeOccluders()
    // подсветка нарушений и выбора
    const pulse = 0.5 + 0.5 * Math.sin(t / 180)
    for (const it of this.items.values()) {
      const bad = this.highlights.has(it.id)
      const sel = it.id === this.selectedId
      const dm = it.decal.material as THREE.MeshBasicMaterial
      dm.color.setHex(bad ? COLORS.removed : COLORS.added)
      dm.opacity = bad ? 0.35 + 0.3 * pulse : sel ? 0.4 : 0
      for (const m of it.materials) {
        m.emissive.setHex(bad ? COLORS.removed : sel ? COLORS.added : 0)
        m.emissiveIntensity = bad ? 0.25 + 0.35 * pulse : sel ? 0.18 : 0
      }
    }
    if (!this.topBox && !this.walk && !this.look && !this.touring) this.controls.update()
    this.renderer.render(this.scene, this.topBox ? this.topCamera : this.camera)
    if (!this.topBox) this.labels.render(this.scene, this.camera)
  }

  private loop = (t: number) => {
    this.raf = requestAnimationFrame(this.loop)
    this.tick(t)
  }

  private resize() {
    const { width: w, height: h } = this.host.getBoundingClientRect()
    // v-show скрывает макет за двумя планами. Сохраняем камеру и буфер до возврата.
    if (!w || !h) {
      cancelAnimationFrame(this.raf)
      this.raf = 0
      this.placing = false
      return
    }
    if (!this.raf) this.raf = requestAnimationFrame(this.loop)
    this.renderer.setSize(w, h)
    this.labels.setSize(w, h)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    // Квартира могла открыться впервые в режиме двух планов.
    if (!this.sized && this.apt) this.fitCamera(true)
    this.sized = true
    if (this.topBox) this.setTopView(true, this.topBox)
  }


  // ---------- прогулка от первого лица ----------

  private currentPlan() { return this.variant === 'remodel' ? this.plans.remodel : this.plans.base }

  /** Сплошные отрезки (см), через которые нельзя пройти: контур и стены текущего варианта. */
  private blockers(): [number, number, number, number][] {
    const apt = this.apt!
    const out: [number, number, number, number][] = []
    apt.outline.forEach((a, i) => { const b = apt.outline[(i + 1) % apt.outline.length]; out.push([a[0], a[1], b[0], b[1]]) })
    for (const w of wallsFor(apt, this.variant, this.currentPlan()))
      if (w.status !== 'removed') out.push(...solidParts(w.line, w.door))
    return out
  }

  private entryInside(): { x: number; y: number; nx: number; ny: number } {
    const apt = this.apt!
    const [x1, y1, x2, y2] = apt.entry
    const e = outlineEdges(apt.outline).find(e => (e.a[0] === e.b[0] ? x1 === x2 && x1 === e.a[0] : y1 === y2 && y1 === e.a[1]))
    const nx = -(e?.nx ?? 0), ny = -(e?.ny ?? 1)
    return { x: (x1 + x2) / 2 + nx * 70, y: (y1 + y2) / 2 + ny * 70, nx, ny }
  }

  private enterFirstPerson(): ViewBackup {
    this.stopTour()
    this.placing = false
    // Завершаем сборку и перелёт камеры до того, как отдадим управление игроку.
    for (const tw of this.tweens) { tw.update(1); tw.done?.() }
    this.tweens = []
    const saved = { pos: this.camera.position.clone(), target: this.controls.target.clone(), wallH: this.wallH }
    if (this.wallH !== FULL_H) { this.wallH = FULL_H; this.buildShell(); this.applyVariant(false) }
    if (this.person) this.person.visible = false
    this.controls.enabled = false
    this.labels.domElement.style.display = 'none'
    this.setFov(true)
    this.lastPose = -Infinity
    return saved
  }

  private leaveFirstPerson(saved: ViewBackup) {
    this.touchLook = null
    this.setFov(false)
    if (this.person) this.person.visible = true
    this.labels.domElement.style.display = ''
    this.camera.position.copy(saved.pos)
    this.controls.target.copy(saved.target)
    this.controls.enabled = true
    if (saved.wallH !== this.wallH) { this.wallH = saved.wallH; this.buildShell(); this.applyVariant(false) }
  }

  private emitPose(t: number) {
    if (t - this.lastPose < 100) return
    this.lastPose = t
    const p = this.camera.position
    this.onWalkPose({ x: this.px(p.x), y: this.py(p.z), yaw: this.camera.rotation.y })
  }

  startWalk(from?: WalkPose) {
    if (!this.apt || this.walk) return
    const look = this.look
    const saved = look?.saved ?? this.enterFirstPerson()
    if (look) { this.look = null; this.onLookState(false) }
    const entry = this.entryInside()
    const start = from ?? look ?? { ...entry, yaw: Math.atan2(-entry.nx, entry.ny) }
    const [x, y] = this.freePoint(start.x, start.y) ?? [start.x, start.y]
    this.camera.position.set(this.wx(x), 1.6, this.wz(y))
    this.camera.rotation.set(look?.pitch ?? -0.34, start.yaw, 0, 'YXZ')

    const el = this.renderer.domElement
    const plc = new PointerLockControls(this.camera, el)
    plc.minPolarAngle = 0.25
    plc.maxPolarAngle = Math.PI - 0.25
    const keys = new Set<string>()
    const velocity = new THREE.Vector2()
    const reset = () => { keys.clear(); velocity.set(0, 0); this.setJoystick(0, 0) }
    const kd = (e: KeyboardEvent) => {
      if ((!plc.isLocked && !this.walk?.dragLook) || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]')) return
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault()
      if (e.repeat) return
      keys.add(e.code)
      if (e.code === 'KeyR') this.rotateHeldItem()
      if (e.code === 'KeyE') this.walkClick()
      if (e.code === 'Space') this.jump()
      if (e.code === 'Escape' && this.walk) {
        if (plc.isLocked) plc.unlock()
        else { this.walk.dragLook = false; reset(); this.emitWalk() }
      }
    }
    const ku = (e: KeyboardEvent) => keys.delete(e.code)
    let wheelAt = -Infinity
    const wheel = (e: WheelEvent) => {
      if (!this.walk?.holding || (!plc.isLocked && !this.walk.dragLook) || !e.deltaY) return
      e.preventDefault()
      if (e.timeStamp - wheelAt > 140) this.rotateHeldItem(e.deltaY < 0 ? -1 : 1)
      wheelAt = e.timeStamp
    }
    const events = new AbortController()
    const { signal } = events
    window.addEventListener('keydown', kd, { signal })
    window.addEventListener('keyup', ku, { signal })
    window.addEventListener('blur', reset, { signal })
    el.addEventListener('wheel', wheel, { passive: false, signal })
    plc.addEventListener('lock', () => this.emitWalk())
    plc.addEventListener('unlock', () => { reset(); this.emitWalk() })
    this.walk = {
      plc, keys, saved, velocity, off: () => events.abort(), last: performance.now(),
      dragLook: false, tapAt: 0, holding: '', aim: '', angle: 0, blocked: false, eye: 1.6, height: 0, rise: 0,
      guides: this.makeGuides(), message: '', messageUntil: 0,
    }
    this.emitPose(performance.now())
    this.emitWalk()
    if (!this.coarse) this.lockWalk()
  }

  lockWalk() {
    if (!this.walk || this.coarse) return
    const w = this.walk
    const fallback = () => {
      if (this.walk !== w) return
      w.dragLook = true
      this.notifyWalk('Для обзора зажмите кнопку мыши и двигайте её')
    }
    try { this.renderer.domElement.requestPointerLock()?.catch(fallback) } catch { fallback() }
  }

  stopWalk() {
    const w = this.walk
    if (!w) return
    w.off()
    if (w.plc.isLocked) w.plc.unlock()
    w.plc.dispose()
    this.setJoystick(0, 0)
    this.clearGroup(w.guides.group)
    w.guides.group.removeFromParent()
    this.restoreHeld()
    this.walk = null
    this.leaveFirstPerson(w.saved)
    this.onWalkExit()
  }

  private emitWalk() {
    const w = this.walk
    if (!w) return
    const name = (id: string) => this.apt?.furniture.find(f => f.id === id)?.name ?? ''
    this.onWalkState({
      locked: document.pointerLockElement === this.renderer.domElement || this.coarse || w.dragLook,
      holding: name(w.holding), aim: name(w.aim), blocked: w.blocked, message: w.message,
    })
  }

  private notifyWalk(message: string) {
    if (!this.walk) return
    this.walk.message = message
    this.walk.messageUntil = performance.now() + 2000
    this.emitWalk()
  }

  private makeGuides() {
    const group = new THREE.Group()
    const box = new THREE.BoxGeometry()
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({
      color: COLORS.added, toneMapped: false, transparent: true, depthWrite: false,
    }))
    // Мягкий ореол вдоль рёбер без постобработки всего кадра.
    const glow = new THREE.Mesh(box, new THREE.ShaderMaterial({
      uniforms: { tint: { value: new THREE.Color(COLORS.added) } },
      transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 v; uniform vec3 tint;
        void main() {
          vec2 d = min(v, 1. - v);
          gl_FragColor = vec4(tint, .55 * exp(-min(d.x, d.y) * 48.));
          #include <colorspace_fragment>
        }`,
    }))
    edges.add(glow)
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({
      transparent: true, opacity: 0.3, depthWrite: false, toneMapped: false,
    }))
    const rim = new THREE.LineSegments(new THREE.EdgesGeometry(floor.geometry), new THREE.LineBasicMaterial({
      transparent: true, opacity: 0.85, depthWrite: false, depthTest: false, toneMapped: false,
    }))
    floor.rotation.x = -Math.PI / 2
    rim.renderOrder = 1
    floor.add(rim)
    edges.visible = floor.visible = false
    group.add(edges, floor)
    this.root.add(group)
    return { group, edges, floor, rim }
  }

  private aimed() {
    this.camera.updateMatrixWorld()
    this.raycaster.setFromCamera(new THREE.Vector2(), this.camera)
    const targets: THREE.Object3D[] = this.occluders.filter(o => o.obj.visible).map(o => o.obj)
    this.items.forEach(it => {
      if (it.group.visible) targets.push(...it.model.children.filter(child => child !== it.decal))
    })
    const hit = this.raycaster.intersectObjects(targets, true)[0]
    return hit && hit.distance < 3.5 ? (hit.object.userData.itemId as string) ?? '' : ''
  }

  private updateAim() {
    const w = this.walk!
    const id = this.aimed()
    const item = this.items.get(id)
    w.guides.edges.visible = !!item
    if (item) {
      const bounds = new THREE.Box3().setFromObject(item.model).expandByScalar(0.012)
      bounds.getCenter(w.guides.edges.position)
      bounds.getSize(w.guides.edges.scale)
    }
    if (w.aim !== id) { w.aim = id; this.emitWalk() }
  }

  grab() { this.walkClick() }

  jump() {
    const w = this.walk
    if (w && !w.height && !w.rise) w.rise = 2.55
  }

  rotateHeldItem(direction = 1) {
    const w = this.walk
    if (!w?.holding) return
    w.angle = ((w.angle + direction * 90 + 360) % 360) as Placed['angle']
    this.previewHeld()
  }

  private restoreHeld() {
    const w = this.walk!
    const item = this.items.get(w.holding)
    const target = item && this.targetPose(w.holding, this.currentPlan())
    if (item && target) this.setPose(item, { ...target, visible: 1 })
    if (item) item.decal.visible = true
    w.holding = ''
    w.blocked = false
    w.guides.floor.visible = false
  }

  private walkClick() {
    const w = this.walk
    if (!w) return
    if (!w.plc.isLocked && !this.coarse && !w.dragLook) { this.lockWalk(); return }
    if (!this.editable) return
    if (w.holding) {
      const placed = this.previewHeld()
      if (!placed || w.blocked) return
      this.onMove(placed)
      this.restoreHeld()
    } else {
      const id = this.aimed()
      const p = this.currentPlan()?.items.find(i => i.id === id)
      if (!p) return
      w.holding = id
      w.angle = p.angle
      w.aim = w.message = ''
      w.guides.edges.visible = false
      this.onSelect(id)
      this.previewHeld()
    }
    this.emitWalk()
  }

  private inFront(f: Furniture, angle: Placed['angle']) {
    const p = { id: f.id, x: 0, y: 0, angle }
    const { w, h } = footprint(f, p)
    const { x, z } = this.camera.position
    const dx = -Math.sin(this.camera.rotation.y), dy = Math.cos(this.camera.rotation.y)
    const reach = 80 + (Math.abs(dx) * w + Math.abs(dy) * h) / 2
    p.x = snap(this.px(x) + dx * reach - w / 2)
    p.y = snap(this.py(z) + dy * reach - h / 2)
    return p
  }

  private occupied() {
    const boxes: Box[] = []
    for (const p of this.currentPlan()?.items ?? []) {
      if (p.id === this.walk?.holding) continue
      const f = this.apt!.furniture.find(f => f.id === p.id)
      if (f) boxes.push(footprint(f, p))
    }
    return boxes
  }

  private canPlace({ x, y, w, h }: Box) {
    const cx = x + w / 2, cy = y + h / 2
    if (!pointInPolygon(cx, cy, this.apt!.outline)) return false
    if (this.occupied().some(b => x < b.x + b.w && x + w > b.x && y < b.y + b.h && y + h > b.y)) return false
    const px = this.px(this.camera.position.x), py = this.py(this.camera.position.z)
    for (const [x1, y1, x2, y2] of this.blockers()) {
      // Касание края допустимо. Проверяем также путь до центра, чтобы не ставить сквозь стену.
      if (Math.min(x1, x2) < x + w && Math.max(x1, x2) > x && Math.min(y1, y2) < y + h && Math.max(y1, y2) > y) return false
      const vertical = x1 === x2
      const k = vertical ? (x1 - px) / (cx - px) : (y1 - py) / (cy - py)
      if (k > 0 && k < 1) {
        const at = vertical ? py + k * (cy - py) : px + k * (cx - px)
        const [a, b] = vertical ? [y1, y2] : [x1, x2]
        if (at >= Math.min(a, b) && at <= Math.max(a, b)) return false
      }
    }
    return true
  }

  private previewHeld() {
    const w = this.walk!
    const f = this.apt!.furniture.find(f => f.id === w.holding)
    const item = this.items.get(w.holding)
    if (!f || !item || !this.currentPlan()?.items.some(p => p.id === w.holding)) {
      this.restoreHeld()
      this.emitWalk()
      return
    }
    const p = this.inFront(f, w.angle)
    const fp = footprint(f, p)
    const blocked = !this.canPlace(fp)
    const x = this.wx(p.x + fp.w / 2), z = this.wz(p.y + fp.h / 2)
    this.setPose(item, { x, z, rot: -p.angle * Math.PI / 180, visible: 1 }, 0.18)
    item.decal.visible = false
    const { floor, rim } = w.guides
    floor.visible = true
    floor.position.set(x, 0.014, z)
    floor.scale.set(fp.w / 100, fp.h / 100, 1)
    floor.material.color.setHex(blocked ? COLORS.removed : COLORS.added)
    rim.material.color.copy(floor.material.color)
    if (blocked !== w.blocked) { w.blocked = blocked; this.emitWalk() }
    return p
  }

  placeNew(slot: number) {
    const w = this.walk, apt = this.apt, c = CATALOG[slot]
    if (!w || !apt || !c || w.holding || !this.editable) return
    if (!this.currentPlan()) return this.notifyWalk('Нет плана для расстановки')
    if (apt.furniture.length >= 14) return this.notifyWalk('В квартире уже 14 предметов')
    const stem = c.name[0].toUpperCase()
    let n = 1
    while (apt.furniture.some(f => f.id === stem + n)) n++
    const item: Furniture = { id: stem + n, name: c.name, size: [...c.size], required: true }
    const p = this.inFront(item, 0)
    if (!this.canPlace(footprint(item, p))) return this.notifyWalk('Здесь мало места. Выберите другое место')
    this.onPlaceNew(item, p)
    this.notifyWalk('Поставлено · ' + c.name)
  }

  private collides(x: number, y: number, walls: Seg[], furniture: Box[]) {
    if (!pointInPolygon(x, y, this.apt!.outline)) return true
    const r = 22
    for (const [x1, y1, x2, y2] of walls) {
      const dx = x2 - x1, dy = y2 - y1
      const k = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1)))
      if (Math.hypot(x - (x1 + dx * k), y - (y1 + dy * k)) < r) return true
    }
    return furniture.some(b => Math.hypot(Math.max(b.x - x, 0, x - b.x - b.w), Math.max(b.y - y, 0, y - b.y - b.h)) < r)
  }

  private freePoint(x: number, y: number, roomId?: number): Pt | undefined {
    const walls = this.blockers(), furniture = this.occupied()
    if (roomId == null && !this.collides(x, y, walls, furniture)) return [x, y]
    const map = computeRooms(this.apt!, wallsFor(this.apt!, this.variant, this.currentPlan()))
    const room = map.rooms[roomId ?? roomAt(map, x, y)]
    if (roomId != null && room) [x, y] = room.label
    let best: Pt | undefined, distance = Infinity
    const cells = room?.cellList ?? (roomId == null ? map.rooms.flatMap(r => r.cellList) : [])
    for (const cell of cells) {
      const cx = map.box.x + (cell % map.cols + 0.5) * GRID
      const cy = map.box.y + (Math.floor(cell / map.cols) + 0.5) * GRID
      const d = (cx - x) ** 2 + (cy - y) ** 2
      if (d < distance && !this.collides(cx, cy, walls, furniture)) {
        best = [cx, cy]; distance = d
        if (!d) break
      }
    }
    return best
  }

  visitRoom(id: number) {
    if (!this.walk && !this.look) return false
    const at = this.freePoint(0, 0, id)
    if (!at) return false
    const [x, y] = at
    if (this.look) { this.look.x = x; this.look.y = y }
    if (this.walk) {
      this.walk.velocity.set(0, 0)
      this.walk.height = this.walk.rise = 0
    }
    this.camera.position.set(this.wx(x), 1.6, this.wz(y))
    this.lastPose = -Infinity
    this.emitPose(performance.now())
    if (this.walk?.holding) this.previewHeld()
    else if (this.walk) this.updateAim()
    return true
  }

  private walkTick(t: number) {
    const w = this.walk!
    const dt = THREE.MathUtils.clamp((t - w.last) / 1000, 0, 0.05)
    w.last = t
    if (w.message && t >= w.messageUntil) this.notifyWalk('')
    if (!w.plc.isLocked && !this.coarse && !w.dragLook) return
    const k = w.keys
    const crouch = k.has('KeyC')
    const speed = crouch ? 85 : k.has('ShiftLeft') || k.has('ShiftRight') ? 285 : 155
    const fwd = Number(k.has('KeyW') || k.has('ArrowUp')) - Number(k.has('KeyS') || k.has('ArrowDown')) + this.joy.y
    const side = Number(k.has('KeyD') || k.has('ArrowRight')) - Number(k.has('KeyA') || k.has('ArrowLeft')) + this.joy.x
    const v = w.velocity
    const yaw = this.camera.rotation.y
    const scale = speed / Math.max(1, Math.hypot(side, fwd))
    v.x = THREE.MathUtils.damp(v.x, scale * (side * Math.cos(yaw) - fwd * Math.sin(yaw)), 12, dt)
    v.y = THREE.MathUtils.damp(v.y, scale * (side * Math.sin(yaw) + fwd * Math.cos(yaw)), 12, dt)
    const pos = this.camera.position
    if (v.lengthSq() > 0.1) {
      const walls = this.blockers(), furniture = this.occupied()
      const x = this.px(pos.x), y = this.py(pos.z)
      const nx = x + v.x * dt, ny = y + v.y * dt
      if (!this.collides(nx, y, walls, furniture)) pos.x = this.wx(nx)
      else v.x = 0
      if (!this.collides(this.px(pos.x), ny, walls, furniture)) pos.z = this.wz(ny)
      else v.y = 0
    }
    w.eye = THREE.MathUtils.damp(w.eye, crouch ? 1.1 : 1.6, 14, dt)
    w.rise -= 9.81 * dt
    w.height = Math.max(0, w.height + w.rise * dt)
    if (!w.height) w.rise = 0
    pos.y = w.eye + w.height
    if (w.holding) this.previewHeld()
    else if (t - this.lastPose >= 100) this.updateAim()
    this.emitPose(t)
  }

  // ---------- вид из точки, человечек, орбита вокруг комнаты ----------

  setJoystick(x: number, y: number) { this.joy = { x, y } }

  /** Внутри квартиры нужен широкий угол, снаружи — узкий «макетный». */
  private setFov(inside: boolean) {
    this.camera.fov = inside ? 72 : 32
    this.camera.updateProjectionMatrix()
  }

  private turn(dx: number, dy: number) {
    const k = 0.005
    if (this.look) {
      this.look.yaw -= dx * k
      this.look.pitch = Math.max(-1.2, Math.min(1.2, this.look.pitch - dy * k))
    } else if (this.walk) {
      const e = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ')
      e.y -= dx * k
      e.x = Math.max(-1.2, Math.min(1.2, e.x - dy * k))
      this.camera.quaternion.setFromEuler(e)
      if (Math.abs(dx) + Math.abs(dy) > 2) this.walk.tapAt = 0
    }
  }

  private applyLook() {
    const l = this.look!
    this.camera.position.set(this.wx(l.x), 1.6, this.wz(l.y))
    this.camera.rotation.set(l.pitch, l.yaw, 0, 'YXZ')
    this.emitPose(performance.now())
  }

  startPlacing() {
    this.placing = true
  }

  private placePerson(x: number, y: number) {
    this.placing = false
    this.renderer.domElement.style.cursor = ''
    if (!this.person) {
      const g = new THREE.Group()
      const m = new THREE.MeshStandardMaterial({ color: COLORS.added, roughness: 0.5 })
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.9, 6, 16), m)
      body.position.y = 0.62
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 16), m)
      head.position.y = 1.36
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 12), m)
      nose.rotation.x = -Math.PI / 2
      nose.position.set(0, 1.36, -0.16)
      ;[body, head, nose].forEach(o => { o.castShadow = true })
      g.add(body, head, nose)
      this.person = g
      this.root.add(g)
    }
    this.person.position.set(this.wx(x), 0, this.wz(y))
    this.person.userData.at = [x, y]
    this.tween(performance.now(), 450, k => { this.person!.scale.setScalar(Math.max(0.001, easeBack(k))) })
    this.onPersonPlaced(x, y)
  }

  /** Камера на уровне глаз человечка; обзор вращается мышью или пальцем. */
  startLook() {
    const at = this.person?.userData.at as [number, number] | undefined
    if (!at) return
    const saved = this.enterFirstPerson()
    const [x, y] = this.freePoint(...at) ?? at
    const yaw = Math.atan2(this.wx(x), this.wz(y))
    this.look = { x, y, yaw, pitch: -0.22, saved }
    this.applyLook()
    this.onLookState(true)
  }

  stopLook() {
    if (!this.look) return
    const { saved } = this.look
    this.look = null
    this.leaveFirstPerson(saved)
    this.onLookState(false)
  }

  /** Повернуть камеру вокруг точки плана (центр комнаты). */
  focus(x: number, y: number, dist = 5) {
    const target = new THREE.Vector3(this.wx(x), 0.4, this.wz(y))
    const dir = this.camera.position.clone().sub(this.controls.target).normalize()
    const fromT = this.controls.target.clone(), fromP = this.camera.position.clone()
    const toP = target.clone().add(dir.multiplyScalar(dist))
    toP.y = Math.max(toP.y, 2.2)
    this.tween(performance.now(), 900, k => {
      const e = easeInOut(k)
      this.controls.target.lerpVectors(fromT, target, e)
      this.camera.position.lerpVectors(fromP, toP, e)
    })
  }

  /** Ближние стены между камерой и центром обзора становятся прозрачными. */
  private fadeOccluders() {
    if (!this.occluders.length) return
    const orbit = !this.walk && !this.look && !this.touring
    const hit = new Set<THREE.Object3D>()
    if (orbit) {
      const from = this.controls.target.clone().setY(0.6)
      const to = this.camera.position.clone()
      const dir = to.clone().sub(from)
      const len = dir.length()
      this.raycaster.set(from, dir.normalize())
      this.raycaster.far = len
      for (const h of this.raycaster.intersectObjects(this.occluders.map(o => o.obj), true)) {
        let o: THREE.Object3D | null = h.object
        while (o && !this.occluders.some(x => x.obj === o)) o = o.parent
        if (o) hit.add(o)
      }
      this.raycaster.far = Infinity
    }
    for (const o of this.occluders) {
      const target = hit.has(o.obj) ? 0.16 : 1
      if (Math.abs(o.fade - target) < 0.01) continue
      o.fade += (target - o.fade) * 0.18
      for (const m of o.mats) { m.opacity = o.fade; m.depthWrite = o.fade > 0.9 }
    }
  }

  // ---------- экскурсия как у риэлтора ----------

  /** Камера входит через дверь и обходит комнаты через проёмы. */
  tour() {
    if (!this.apt || this.walk) return
    const apt = this.apt
    const walls = wallsFor(apt, this.variant, this.currentPlan())
    const map = computeRooms(apt, walls)
    const big = map.rooms.filter(r => r.area >= 2)
    if (!big.length) return
    const s = this.entryInside()
    const startRoom = roomAt(map, s.x, s.y)
    // граф комнат через проёмы
    const links = new Map<number, { to: number; door: [number, number] }[]>()
    for (const w of walls) {
      if (w.status === 'removed' || !w.door) continue
      const [dx1, dy1, dx2, dy2] = w.door
      const mx = (dx1 + dx2) / 2, my = (dy1 + dy2) / 2
      const vertical = dx1 === dx2
      const a = roomAt(map, vertical ? mx - 25 : mx, vertical ? my : my - 25)
      const b = roomAt(map, vertical ? mx + 25 : mx, vertical ? my : my + 25)
      if (a < 0 || b < 0 || a === b) continue
      if (!links.has(a)) links.set(a, [])
      if (!links.has(b)) links.set(b, [])
      links.get(a)!.push({ to: b, door: [mx, my] })
      links.get(b)!.push({ to: a, door: [mx, my] })
    }
    const center = (id: number) => map.rooms[id]?.label ?? [s.x, s.y]
    const path: { x: number; y: number; dwell: boolean }[] = [{ x: s.x, y: s.y, dwell: false }]
    const seen = new Set<number>()
    const visit = (id: number) => {
      seen.add(id)
      const c = center(id)
      path.push({ x: c[0], y: c[1], dwell: true })
      for (const l of links.get(id) ?? []) {
        if (seen.has(l.to)) continue
        path.push({ x: l.door[0], y: l.door[1], dwell: false })
        visit(l.to)
        path.push({ x: l.door[0], y: l.door[1], dwell: false })
        path.push({ x: c[0], y: c[1], dwell: false })
      }
    }
    visit(startRoom >= 0 ? startRoom : big[0].id)
    // уберём лишний возврат в конце
    while (path.length > 2 && !path[path.length - 1].dwell) path.pop()

    this.touring = true
    this.controls.enabled = false
    this.setFov(true)
    const savedH = this.wallH
    if (this.wallH !== FULL_H) { this.wallH = FULL_H; this.buildShell(); this.applyVariant(false) }
    this.labels.domElement.style.display = 'none'
    const H = 1.55
    const ent = this.entryInside()
    const frames: { pos: THREE.Vector3; look: THREE.Vector3; dur: number }[] = []
    const P = (x: number, y: number, h = H) => new THREE.Vector3(this.wx(x), h, this.wz(y))
    frames.push({ pos: P(ent.x - ent.nx * 420, ent.y - ent.ny * 420, 2.6), look: P(ent.x, ent.y, 1.2), dur: 1400 })
    frames.push({ pos: P(ent.x - ent.nx * 60, ent.y - ent.ny * 60), look: P(ent.x + ent.nx * 300, ent.y + ent.ny * 300, 1.3), dur: 1500 })
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i]
      const dist = Math.hypot(b.x - a.x, b.y - a.y)
      const ahead = path[i + 1] ?? b
      const lx = b.x + (ahead.x - b.x) * 0.5 + (b.x - a.x) * 0.6
      const ly = b.y + (ahead.y - b.y) * 0.5 + (b.y - a.y) * 0.6
      frames.push({ pos: P(b.x, b.y), look: P(lx, ly, 1.25), dur: Math.max(700, dist * 7) })
      if (b.dwell) {
        // медленный осмотр комнаты
        for (let k = 1; k <= 3; k++) {
          const ang = Math.atan2(ly - b.y, lx - b.x) + (k * Math.PI) / 2.2
          frames.push({ pos: P(b.x, b.y), look: P(b.x + Math.cos(ang) * 300, b.y + Math.sin(ang) * 300, 1.2), dur: 1100 })
        }
      }
    }
    const size = Math.max(this.box.w, this.box.h) / 100
    frames.push({ pos: new THREE.Vector3(-size * 0.7, size * 1.6 + 2, size * 1.2), look: new THREE.Vector3(0, 0, 0), dur: 2200 })

    const look = new THREE.Vector3()
    this.controls.target.clone()
    look.copy(this.controls.target)
    let at = performance.now()
    let fromPos = this.camera.position.clone(), fromLook = look.clone()
    frames.forEach(f => {
      const fp = fromPos.clone(), fl = fromLook.clone()
      this.tween(at, f.dur, k => {
        if (!this.touring) return
        const e = easeInOut(k)
        this.camera.position.lerpVectors(fp, f.pos, e)
        look.lerpVectors(fl, f.look, e)
        this.camera.lookAt(look)
      })
      at += f.dur
      fromPos = f.pos; fromLook = f.look
    })
    this.tween(at, 1, () => {}, () => { if (this.touring) this.finishTour(savedH, frames[frames.length - 1].look) })
    ;(this as unknown as { tourSaved: number }).tourSaved = savedH
  }

  private finishTour(savedH: number, target: THREE.Vector3) {
    this.touring = false
    this.setFov(false)
    this.labels.domElement.style.display = ''
    this.controls.target.copy(target)
    this.controls.enabled = true
    if (savedH !== this.wallH) { this.wallH = savedH; this.buildShell(); this.applyVariant(false) }
    this.onTourEnd()
  }

  stopTour() {
    if (!this.touring) return
    this.tweens = []
    this.finishTour((this as unknown as { tourSaved: number }).tourSaved ?? CUT_H, new THREE.Vector3())
    this.fitCamera(false)
  }

  get isTouring() { return this.touring }

  // ---------- перетаскивание мебели ----------

  private pick(e: PointerEvent): string {
    const r = this.renderer.domElement.getBoundingClientRect()
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    this.raycaster.setFromCamera(ndc, this.camera)
    const targets: THREE.Object3D[] = []
    this.items.forEach(it => { if (it.group.visible) targets.push(it.group) })
    const hit = this.raycaster.intersectObjects(targets, true)[0]
    return (hit?.object.userData.itemId as string) ?? ''
  }

  private floorPoint(e: PointerEvent): THREE.Vector3 | null {
    const r = this.renderer.domElement.getBoundingClientRect()
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    this.raycaster.setFromCamera(ndc, this.camera)
    const p = new THREE.Vector3()
    return this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p) ? p : null
  }

  private bindPointer() {
    const el = this.renderer.domElement
    el.addEventListener('pointerdown', e => {
      if (this.touring) { this.stopTour(); return }
      if (this.placing) {
        const pt = this.floorPoint(e)
        if (pt) this.placePerson(snap(this.px(pt.x)), snap(this.py(pt.z)))
        return
      }
      if (this.look || (this.walk && (this.coarse || this.walk.dragLook))) {
        if (this.walk && e.pointerType !== 'mouse' && e.clientX < el.clientWidth * 0.4) return
        this.touchLook = { id: e.pointerId, x: e.clientX, y: e.clientY }
        el.setPointerCapture(e.pointerId)
        if (this.walk) this.walk.tapAt = performance.now()
        return
      }
      if (this.walk) { this.walkClick(); return }
      const id = this.pick(e)
      if (!id) return
      const plan = this.variant === 'remodel' ? this.plans.remodel : this.plans.base
      const placed = plan?.items.find(i => i.id === id)
      const pt = this.floorPoint(e)
      if (!placed || !pt) { this.onSelect(id); return }
      this.drag = { id, ox: this.px(pt.x) - placed.x, oy: this.py(pt.z) - placed.y, moved: false, sx: e.clientX, sy: e.clientY }
      this.controls.enabled = false
      el.setPointerCapture(e.pointerId)
    })
    el.addEventListener('pointermove', e => {
      if (this.touchLook && e.pointerId === this.touchLook.id) {
        const dx = e.clientX - this.touchLook.x, dy = e.clientY - this.touchLook.y
        this.touchLook.x = e.clientX; this.touchLook.y = e.clientY
        this.turn(dx, dy)
        return
      }
      if (this.walk || this.touring || this.look) return
      if (this.placing) { el.style.cursor = 'crosshair'; return }
      if (!this.drag) {
        el.style.cursor = this.pick(e) ? (this.editable ? 'grab' : 'pointer') : ''
        return
      }
      if (!this.editable) return
      if (Math.hypot(e.clientX - this.drag.sx, e.clientY - this.drag.sy) > 4) this.drag.moved = true
      if (!this.drag.moved) return
      el.style.cursor = 'grabbing'
      const pt = this.floorPoint(e)
      if (!pt) return
      const plan = this.variant === 'remodel' ? this.plans.remodel : this.plans.base
      const placed = plan?.items.find(i => i.id === this.drag!.id)
      if (!placed) return
      const x = snap(this.px(pt.x) - this.drag.ox), y = snap(this.py(pt.z) - this.drag.oy)
      if (x !== placed.x || y !== placed.y) this.onMove({ ...placed, x, y })
    })
    const end = (e: PointerEvent) => {
      if (this.touchLook && e.pointerId === this.touchLook.id) {
        this.touchLook = null
        const w = this.walk
        if (e.type === 'pointerup' && w?.tapAt && performance.now() - w.tapAt < 220) this.walkClick()
        return
      }
      if (!this.drag) return
      if (!this.drag.moved) this.onSelect(this.drag.id)
      this.drag = null
      this.controls.enabled = true
      el.style.cursor = ''
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
    }
    el.addEventListener('pointerup', end)
    el.addEventListener('pointercancel', end)
  }
}

function wallSig(p: Plan | null) {
  if (!p || !('remove' in p)) return null
  const r = p as RemodelPlan
  return [r.remove, r.add]
}

let hatch: THREE.CanvasTexture | null = null
function hatchTexture() {
  if (hatch) return hatch
  const c = document.createElement('canvas')
  c.width = c.height = 32
  const x = c.getContext('2d')!
  x.fillStyle = '#3b4146'
  x.fillRect(0, 0, 32, 32)
  x.strokeStyle = '#7d858b'
  x.lineWidth = 3
  for (let i = -32; i < 64; i += 10) { x.beginPath(); x.moveTo(i, 32); x.lineTo(i + 32, 0); x.stroke() }
  hatch = new THREE.CanvasTexture(c)
  hatch.wrapS = hatch.wrapT = THREE.RepeatWrapping
  ;(hatch as unknown as { shared: boolean }).shared = true
  return hatch
}
