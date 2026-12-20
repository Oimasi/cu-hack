<script setup lang="ts">
import { defineAsyncComponent, defineComponent, h, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Box } from '../geometry'
import type { MaquetteScene, ScenePlans, WalkPose, WalkState } from '../scene'
import type { Apartment, Furniture, Placed, Variant } from '../types'

const props = withDefaults(defineProps<{
  apt: Apartment
  plans: ScenePlans
  variant: Variant
  buildKey?: number
  highlights?: string[]
  selected?: string
  fullWalls?: boolean
  editable?: boolean
  autoRotate?: boolean
  topBox?: Box
  colors?: Record<string, string>
}>(), { buildKey: 0, highlights: () => [], selected: '', fullWalls: false, editable: true, autoRotate: false })

const emit = defineEmits<{
  move: [p: Placed]; select: [id: string]
  walk: [s: WalkState | null]; tourEnd: []
  walkPose: [pose: WalkPose]; placeNew: [item: Furniture, placed: Placed]
  person: [x: number, y: number]; look: [on: boolean]
}>()
// Обе точки входа (старт и редактор) загружают WebGL только при показе макета.
const MaquetteHost = defineAsyncComponent(async () => {
  const { MaquetteScene } = await import('../scene')
  return defineComponent(() => {
    const host = ref<HTMLDivElement>()
    onMounted(() => mount(new MaquetteScene(host.value!)))
    return () => h('div', { ref: host, class: 'maquette' })
  })
})

const ready = ref(false)
let scene: MaquetteScene | null = null
let lastAptId = ''
let lastBuild = -1

// Сохраняем предыдущий состав для сравнения в updatePlans даже при push в реактивный массив.
function sceneApartment() { return { ...props.apt, furniture: [...props.apt.furniture] } }

function load(assemble: boolean) {
  if (!scene) return
  scene.setApartment(sceneApartment(), props.plans, props.variant, assemble && !props.topBox)
  if (props.topBox) scene.setTopView(true, props.topBox)
  applyColors()
  lastAptId = props.apt.id
  lastBuild = props.buildKey
}

function applyColors() {
  for (const [id, hex] of Object.entries(props.colors ?? {})) scene?.setItemColor(id, hex)
}

function mount(instance: MaquetteScene) {
  scene = instance
  scene.onMove = p => emit('move', p)
  scene.onPlaceNew = (item, placed) => emit('placeNew', item, placed)
  scene.onWalkPose = pose => emit('walkPose', pose)
  scene.onSelect = id => emit('select', id)
  scene.onWalkState = st => emit('walk', st)
  scene.onWalkExit = () => emit('walk', null)
  scene.onTourEnd = () => emit('tourEnd')
  scene.onPersonPlaced = (x, y) => emit('person', x, y)
  scene.onLookState = on => emit('look', on)
  scene.editable = props.editable
  scene.setWallMode(props.fullWalls)
  scene.setAutoRotate(props.autoRotate)
  load(true)
  scene.setHighlights(props.highlights, props.selected)
  ready.value = true
}

onBeforeUnmount(() => {
  scene?.stopWalk()
  scene?.stopLook()
  scene?.dispose()
})

watch(() => [props.apt.id, props.buildKey] as const, ([id, key]) => {
  if (id !== lastAptId || key !== lastBuild) load(true)
})
watch(() => [props.plans, props.apt.furniture, props.apt.walls], () => {
  if (props.apt.id === lastAptId) scene?.updatePlans(props.plans, sceneApartment())
}, { deep: true })
watch(() => props.variant, v => scene?.setVariant(v))
watch(() => props.topBox, box => scene?.setTopView(!!box, box))
watch(() => props.colors, applyColors, { deep: true })
watch(() => props.fullWalls, v => scene?.setWallMode(v))
watch(() => props.editable, v => { if (scene) scene.editable = v })
watch(() => props.autoRotate, v => scene?.setAutoRotate(v))
watch(() => [props.highlights, props.selected] as const, ([h, s]) => scene?.setHighlights(h, s), { deep: true })

defineExpose({
  ready,
  screenPos: (id: string) => scene?.screenPos(id) ?? null,
  snapshot: () => scene?.snapshot() ?? '',
  replay: () => load(true),
  startWalk: () => scene?.startWalk(),
  lockWalk: () => scene?.lockWalk(),
  stopWalk: () => scene?.stopWalk(),
  tour: () => scene?.tour(),
  stopTour: () => scene?.stopTour(),
  startPlacing: () => scene?.startPlacing(),
  startLook: () => scene?.startLook(),
  stopLook: () => scene?.stopLook(),
  focus: (x: number, y: number) => scene?.focus(x, y),
  setJoystick: (x: number, y: number) => scene?.setJoystick(x, y),
  coarse: () => scene?.coarse ?? false,
  visitRoom: (id: number) => scene?.visitRoom(id),
  jump: () => scene?.jump(),
  placeNew: (slot: number) => scene?.placeNew(slot),
  grab: () => scene?.grab(),
  rotateHeld: () => scene?.rotateHeldItem(),
})
</script>

<template>
  <MaquetteHost />
</template>

<style scoped>
.maquette { position: relative; width: 100%; height: 100%; overflow: hidden; }
.maquette :deep(canvas) { display: block; outline: none; }
</style>
