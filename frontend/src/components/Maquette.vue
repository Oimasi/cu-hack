<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { MaquetteScene, type ScenePlans } from '../scene'
import type { Apartment, Placed, Variant } from '../types'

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
}>(), { buildKey: 0, highlights: () => [], selected: '', fullWalls: false, editable: true, autoRotate: false })

const emit = defineEmits<{
  move: [p: Placed]; select: [id: string]
  walk: [s: { locked: boolean; holding: string; aim: string } | null]; tourEnd: []
  person: [x: number, y: number]; look: [on: boolean]
}>()
const host = ref<HTMLDivElement>()
let scene: MaquetteScene | null = null
let lastAptId = ''
let lastBuild = -1

function load(assemble: boolean) {
  if (!scene) return
  scene.setApartment(props.apt, props.plans, props.variant, assemble)
  lastAptId = props.apt.id
  lastBuild = props.buildKey
}

onMounted(() => {
  scene = new MaquetteScene(host.value!)
  scene.onMove = p => emit('move', p)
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
})

onBeforeUnmount(() => scene?.dispose())

watch(() => [props.apt.id, props.buildKey] as const, ([id, key]) => {
  if (id !== lastAptId || key !== lastBuild) load(true)
})
watch(() => [props.plans, props.apt.furniture, props.apt.walls], () => {
  if (props.apt.id === lastAptId) scene?.updatePlans(props.plans, props.apt)
}, { deep: true })
watch(() => props.variant, v => scene?.setVariant(v))
watch(() => props.fullWalls, v => scene?.setWallMode(v))
watch(() => props.editable, v => { if (scene) scene.editable = v })
watch(() => props.autoRotate, v => scene?.setAutoRotate(v))
watch(() => [props.highlights, props.selected] as const, ([h, s]) => scene?.setHighlights(h, s), { deep: true })

defineExpose({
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
  grab: () => scene?.grab(),
  rotateHeld: () => scene?.rotateHeldItem(),
})
</script>

<template>
  <div ref="host" class="maquette" />
</template>

<style scoped>
.maquette { position: relative; width: 100%; height: 100%; overflow: hidden; }
.maquette :deep(canvas) { display: block; outline: none; }
</style>
