// Самопроверка чистой логики фронта: npm run selfcheck
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseCommands } from '../src/commands.ts'
import { computeRooms, footprint, rotated, wallsFor } from '../src/geometry.ts'
import { decodePlan, encodePlan } from '../src/share.ts'
import type { Apartment, ApartmentResult, Batch, RemodelPlan } from '../src/types.ts'

const dir = new URL('../../docs/Metrazh_Start_Data/', import.meta.url)
const demo = JSON.parse(readFileSync(new URL('demo.json', dir), 'utf8')) as Batch
const demoRes = JSON.parse(readFileSync(new URL('demo_results.json', dir), 'utf8')) as { results: ApartmentResult[] }
const batch = JSON.parse(readFileSync(new URL('batch.json', dir), 'utf8')) as Batch
const a01: Apartment = demo.apartments[0]

// Комнаты: студия A01 — одна комната, с новой перегородкой из примера — две.
assert.equal(computeRooms(a01, wallsFor(a01, 'base', null)).rooms.length, 1)
const remodel = demoRes.results[0].remodel as RemodelPlan
const r2 = computeRooms(a01, wallsFor(a01, 'remodel', remodel))
assert.equal(r2.rooms.length, 2)
assert.equal(Math.round(r2.rooms.reduce((s, r) => s + r.area, 0)), 27)

// Комнаты в наборе: A05 — три внутренние стены дают четыре комнаты.
const a05 = batch.apartments.find(a => a.id === 'A05')!
assert.equal(computeRooms(a05, wallsFor(a05, 'base', null)).rooms.length, 4)
// Г-образная A03: площадь вне выреза не считается
const a03 = batch.apartments.find(a => a.id === 'A03')!
const rooms03 = computeRooms(a03, wallsFor(a03, 'base', null))
assert.equal(Math.round(rooms03.rooms.reduce((s, r) => s + r.area, 0) * 100), 640 * 500 / 100 + 400 * 300 / 100)

// Поворот вокруг центра меняет габарит местами и держит сетку.
const W = a01.furniture.find(f => f.id === 'W')!
const r = rotated(W, { id: 'W', x: 540, y: 20, angle: 90 })
assert.equal(r.angle, 180)
assert.deepEqual([footprint(W, r).w, footprint(W, r).h], [150, 60])
assert.equal(r.x % 10 + r.y % 10, 0)

// Команды.
let p = parseCommands('добавь диван, стол у окна', a01)
assert.equal(p.actions[0].type, 'addFurniture')
assert.equal(p.actions[1].type, 'addWish')
p = parseCommands('кровать и стол в разных комнатах', a01)
assert.deepEqual(p.actions[0], { type: 'addWish', wish: { id: 'p3', type: 'separate', items: ['B', 'D'] } })
p = parseCommands('убери кресло. поверни шкаф', a01)
assert.deepEqual(p.actions.map(a => a.type), ['removeFurniture', 'rotate'])
p = parseCommands('шкаф 120 на 60', a01)
assert.deepEqual(p.actions[0], { type: 'resize', id: 'W', size: [120, 60] })
p = parseCommands('отдельная комната для кровати', a01)
assert.deepEqual(p.actions[0], { type: 'addWish', wish: { id: 'p3', type: 'exclusive_room', items: ['B'] } })
p = parseCommands('спой песню', a01)
assert.equal(p.actions.length, 0)
assert.equal(p.missed.length, 1)

// Ссылка «поделиться» восстанавливает план без потерь.
const code = await encodePlan({ v: 1, apt: a01, result: demoRes.results[0], variant: 'remodel' })
const back = await decodePlan(code)
assert.deepEqual(back.result, demoRes.results[0])
assert.ok(code.length < 2000, `ссылка слишком длинная: ${code.length}`)

console.log('selfcheck ok')
