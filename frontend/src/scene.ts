import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js'
import { buildFurniture } from './furniture3d'
import {
  bbox, computeRooms, fmtArea, footprint, outlineEdges, pointInPolygon, roomAt, rotated, snap, solidParts, wallsFor,
  type Box, type ShownWall,
} from './geometry'
import type { Apartment, Placed, Plan, RemodelPlan, Seg, Variant } from './types'

export interface ScenePlans { base: Plan | null; remodel: Plan | null }

const FULL_H = 2.7
const CUT_H = 1.25
const OUTER_T = 0.14
const INNER_T = 0.1

const COLORS = {
  paper: 0xe9ebe6,
  board: 0xfbfbf8,
  bearing: 0x3b4146,
  partition: 0xf3f2ee,
  added: 0x2747e8,
  removed: 0xe2412b,
  glass: 0x9cc6ea,
}
export const ROOM_TINTS = ['#ead9bd', '#dfe4dd', '#e8dccb', '#dbe1e6', '#efe3cf', '#e3ddd6', '#e6e9d8', '#eadad2']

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
  private controls: OrbitControls
  private root = new THREE.Group()
  private shell = new THREE.Group()
  private items = new Map<string, ItemObj>()
  private walls: WallObj[] = []
  private floor?: THREE.Mesh
  private roomLabels: CSS2DObject[] = []
  private tweens: Tween[] = []
  private raf = 0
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
    plc: PointerLockControls; keys: Set<string>; saved: { pos: THREE.Vector3; target: THREE.Vector3; wallH: number }
    holding: string; last: number; blockers: [number, number, number, number][]
  } | null = null
  private touring = false
  private occluders: { obj: THREE.Object3D; mats: THREE.MeshStandardMaterial[]; fade: number }[] = []
  private look: { x: number; y: number; yaw: number; pitch: number; drag: { x: number; y: number } | null } | null = null
  private person?: THREE.Group
  private placing = false
  private joy = { x: 0, y: 0 }
  private touchLook: { id: number; x: number; y: number } | null = null
  readonly coarse = matchMedia('(pointer: coarse)').matches
  onPersonPlaced: (x: number, y: number) => void = () => {}
  onLookState: (on: boolean) => void = () => {}
  editable = true
  onWalkState: (s: { locked: boolean; holding: string; aim: string }) => void = () => {}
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
    const loop = (t: number) => { this.raf = requestAnimationFrame(loop); this.tick(t) }
    this.raf = requestAnimationFrame(loop)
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
    const furnChanged = JSON.stringify(apt.furniture) !== JSON.stringify(this.apt?.furniture)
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
    this.renderer.dispose()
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
      const color = w.status === 'added' ? COLORS.added : w.loadBearing ? COLORS.bearing : COLORS.partition
      const m = new THREE.MeshStandardMaterial({
        color, roughness: 0.85, transparent: true,
        emissive: w.status === 'added' ? new THREE.Color(COLORS.added) : new THREE.Color(0),
        emissiveIntensity: w.status === 'added' ? 0.25 : 0,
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
    map.rooms.forEach(r => {
      ctx.fillStyle = ROOM_TINTS[r.id % ROOM_TINTS.length]
      for (const c of r.cellList) {
        const i = c % map.cols, j = (c - i) / map.cols
        ctx.fillRect(i * cell, cv.height - (j + 1) * cell, cell + 0.6, cell + 0.6)
      }
    })
    // паркет: доски по 20 см со сдвигом стыков
    ctx.globalCompositeOperation = 'source-atop'
    ctx.strokeStyle = 'rgba(80,60,30,0.07)'
    ctx.lineWidth = 1
    for (let y = 0, row = 0; y < cv.height; y += 20 * k, row++) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(cv.width, y); ctx.stroke()
      for (let x = ((row * 37) % 120) * k; x < cv.width; x += 120 * k) {
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 20 * k); ctx.stroke()
      }
    }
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
      const materials: THREE.MeshStandardMaterial[] = []
      model.traverse(o => {
        const mesh = o as THREE.Mesh
        if (mesh.isMesh) {
          const m = (mesh.material as THREE.MeshStandardMaterial).clone()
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
    const dur = animate && !this.reduced ? 1100 : 0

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
    this.fadeOccluders()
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
    if (!this.walk && !this.touring) this.controls.update()
    this.renderer.render(this.scene, this.camera)
    this.labels.render(this.scene, this.camera)
  }

  private resize() {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1
    this.renderer.setSize(w, h)
    this.labels.setSize(w, h)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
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

  startWalk(from?: { x: number; y: number; yaw: number }) {
    if (!this.apt || this.walk) return
    this.stopTour()
    const lookFrom = this.look
    if (this.look) { this.look = null; this.onLookState(false) }
    from ??= lookFrom ? { x: lookFrom.x, y: lookFrom.y, yaw: lookFrom.yaw } : undefined
    const saved = { pos: this.camera.position.clone(), target: this.controls.target.clone(), wallH: this.wallH }
    if (this.wallH !== FULL_H) { this.wallH = FULL_H; this.buildShell(); this.applyVariant(false) }
    this.controls.enabled = false
    this.setFov(true)
    const plc = new PointerLockControls(this.camera, this.renderer.domElement)
    const s = this.entryInside()
    if (from) {
      this.camera.position.set(this.wx(from.x), 1.6, this.wz(from.y))
      this.camera.rotation.set(0, from.yaw, 0, 'YXZ')
    } else {
      this.camera.position.set(this.wx(s.x), 1.6, this.wz(s.y))
      this.camera.lookAt(this.wx(s.x + s.nx * 300), 1.4, this.wz(s.y + s.ny * 300))
    }
    const keys = new Set<string>()
    const kd = (e: KeyboardEvent) => {
      keys.add(e.code)
      if (e.code === 'KeyR' && this.walk?.holding) this.rotateHeld()
      if (e.code === 'KeyE') this.walkClick()
    }
    const ku = (e: KeyboardEvent) => keys.delete(e.code)
    window.addEventListener('keydown', kd)
    window.addEventListener('keyup', ku)
    plc.addEventListener('lock', () => this.emitWalk())
    plc.addEventListener('unlock', () => this.emitWalk())
    this.walk = { plc, keys, saved, holding: '', last: performance.now(), blockers: this.blockers() }
    ;(this.walk as unknown as { off: () => void }).off = () => {
      window.removeEventListener('keydown', kd)
      window.removeEventListener('keyup', ku)
    }
    this.labels.domElement.style.display = 'none'
    if (!this.coarse) { try { plc.lock() } catch { /* блокировка курсора требует жеста пользователя */ } }
    this.emitWalk()
  }

  grab() { this.walkClick() }
  rotateHeldItem() { if (this.walk?.holding) this.rotateHeld() }

  lockWalk() { try { this.walk?.plc.lock() } catch { /* нет жеста */ } }

  stopWalk() {
    const w = this.walk
    if (!w) return
    if (w.holding) w.holding = ''
    ;(w as unknown as { off: () => void }).off()
    if (w.plc.isLocked) w.plc.unlock()
    w.plc.dispose()
    this.walk = null
    this.setFov(false)
    this.labels.domElement.style.display = ''
    this.camera.position.copy(w.saved.pos)
    this.controls.target.copy(w.saved.target)
    this.controls.enabled = true
    if (w.saved.wallH !== this.wallH) { this.wallH = w.saved.wallH; this.buildShell(); this.applyVariant(false) }
    this.onWalkExit()
  }

  private emitWalk(aim = '') {
    if (!this.walk) return
    const name = (id: string) => this.apt?.furniture.find(f => f.id === id)?.name ?? ''
    this.onWalkState({ locked: this.walk.plc.isLocked || this.coarse, holding: name(this.walk.holding), aim: name(aim) })
  }

  private aimed(): string {
    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera)
    const targets: THREE.Object3D[] = []
    this.items.forEach(it => { if (it.group.visible) targets.push(it.group) })
    const hit = this.raycaster.intersectObjects(targets, true)[0]
    return hit && hit.distance < 3.5 ? (hit.object.userData.itemId as string) ?? '' : ''
  }

  private walkClick() {
    const w = this.walk
    if (!w) return
    if (!w.plc.isLocked && !this.coarse) { this.lockWalk(); return }
    if (w.holding) { w.holding = ''; this.emitWalk(); return }
    if (!this.editable) return
    const id = this.aimed()
    if (id) { w.holding = id; this.onSelect(id); this.emitWalk() }
  }

  private rotateHeld() {
    const w = this.walk!
    const f = this.apt!.furniture.find(x => x.id === w.holding)
    const p = this.currentPlan()?.items.find(i => i.id === w.holding)
    if (f && p) this.onMove(rotated(f, p))
  }

  private collides(x: number, y: number) {
    if (!pointInPolygon(x, y, this.apt!.outline)) return true
    const r = 22
    for (const [x1, y1, x2, y2] of this.walk!.blockers) {
      const dx = x2 - x1, dy = y2 - y1
      const k = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1)))
      if (Math.hypot(x - (x1 + dx * k), y - (y1 + dy * k)) < r) return true
    }
    return false
  }

  private walkTick(t: number) {
    const w = this.walk!
    const dt = Math.min(0.05, (t - w.last) / 1000)
    w.last = t
    w.blockers = this.blockers()
    const k = w.keys
    const speed = (k.has('ShiftLeft') || k.has('ShiftRight') ? 2.6 : 1.4) * dt
    const fwd = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) + this.joy.y
    const side = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) + this.joy.x
    if (fwd || side) {
      const dir = new THREE.Vector3()
      this.camera.getWorldDirection(dir)
      dir.y = 0
      dir.normalize()
      const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0))
      const mv = dir.multiplyScalar(fwd).add(right.multiplyScalar(side)).normalize().multiplyScalar(speed)
      const cx = this.px(this.camera.position.x), cy = this.py(this.camera.position.z)
      const nx = cx + mv.x * 100, ny = cy - mv.z * 100
      // скольжение вдоль стен: пробуем по осям отдельно
      if (!this.collides(nx, ny)) this.camera.position.set(this.wx(nx), 1.6, this.wz(ny))
      else if (!this.collides(nx, cy)) this.camera.position.x = this.wx(nx)
      else if (!this.collides(cx, ny)) this.camera.position.z = this.wz(ny)
    }
    // лёгкое покачивание шага
    this.camera.position.y = 1.6 + (fwd || side ? Math.sin(t / 140) * 0.015 : 0)

    if (w.holding) {
      const f = this.apt!.furniture.find(x => x.id === w.holding)
      const p = this.currentPlan()?.items.find(i => i.id === w.holding)
      if (f && p) {
        const dir = new THREE.Vector3()
        this.camera.getWorldDirection(dir)
        dir.y = 0
        dir.normalize()
        const fp = footprint(f, p)
        const reach = 0.6 + Math.max(fp.w, fp.h) / 200
        const cxw = this.camera.position.x + dir.x * reach, czw = this.camera.position.z + dir.z * reach
        const x = snap(this.px(cxw) - fp.w / 2), y = snap(this.py(czw) - fp.h / 2)
        if (x !== p.x || y !== p.y) this.onMove({ ...p, x, y })
      }
    } else if (Math.floor(t / 120) !== Math.floor((t - dt * 1000) / 120)) {
      this.emitWalk(this.aimed())
    }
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
    }
  }

  private applyLook() {
    const l = this.look!
    this.camera.position.set(this.wx(l.x), 1.6, this.wz(l.y))
    this.camera.rotation.set(l.pitch, l.yaw, 0, 'YXZ')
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
    this.stopTour()
    if (this.wallH !== FULL_H) {
      ;(this as unknown as { lookSavedH: number }).lookSavedH = this.wallH
      this.wallH = FULL_H; this.buildShell(); this.applyVariant(false)
    }
    ;(this as unknown as { lookSavedCam: [THREE.Vector3, THREE.Vector3] }).lookSavedCam = [this.camera.position.clone(), this.controls.target.clone()]
    this.person!.visible = false
    this.controls.enabled = false
    this.setFov(true)
    this.labels.domElement.style.display = 'none'
    // смотрим в сторону центра квартиры
    const yaw = Math.atan2(-(0 - this.wx(at[0])), -(0 - this.wz(at[1]))) + Math.PI
    this.look = { x: at[0], y: at[1], yaw, pitch: -0.08, drag: null }
    this.onLookState(true)
  }

  stopLook() {
    if (!this.look) return
    this.look = null
    this.setFov(false)
    if (this.person) this.person.visible = true
    const saved = (this as unknown as { lookSavedCam?: [THREE.Vector3, THREE.Vector3] }).lookSavedCam
    if (saved) { this.camera.position.copy(saved[0]); this.controls.target.copy(saved[1]) }
    const h = (this as unknown as { lookSavedH?: number }).lookSavedH
    if (h && h !== this.wallH) { this.wallH = h; this.buildShell(); this.applyVariant(false) }
    this.controls.enabled = true
    this.labels.domElement.style.display = ''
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
      if (this.look || (this.walk && !this.walk.plc.isLocked && this.coarse)) {
        if (this.walk && e.pointerType !== 'mouse' && e.clientX < el.clientWidth * 0.4) return
        this.touchLook = { id: e.pointerId, x: e.clientX, y: e.clientY }
        el.setPointerCapture(e.pointerId)
        if (this.walk) (this.walk as unknown as { tapAt: number }).tapAt = performance.now()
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
        const w = this.walk as unknown as { tapAt?: number } | null
        if (w?.tapAt && performance.now() - w.tapAt < 220) this.walkClick()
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
