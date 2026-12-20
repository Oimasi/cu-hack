// Самопроверка чистой логики фронта: npm run selfcheck
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { interpretReply, parseCommands } from '../src/commands.ts'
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
for (const text of ['кровать в общую комнату блять поставь', 'поставь кровать в гостиную', 'в гостиную поставь B']) {
  assert.equal(parseCommands(text, a01).actions.length, 0)
}
for (const text of ['поставь стол у окна', 'у окна D поставь']) {
  assert.deepEqual(parseCommands(text, a01).actions, [{ type: 'addWish', wish: a01.wishes[0] }])
}
assert.equal(parseCommands('поставь диван в гостиную', a01).actions.length, 0)
const reply = { commands: [], message: 'Куда поставить кровать?', plan: null, report: null }
assert.throws(() => interpretReply(reply, a01, remodel), /Куда поставить кровать/)
const report = { valid: true, wishes: [], violations: [] }
const changed = { ...remodel, items: remodel.items.map(p => p.id === 'B' ? { ...p, x: 10 } : p) }
const moved = interpretReply({ ...reply, plan: changed, report }, a01, remodel)
assert.ok('items' in moved && moved.items === changed.items && moved.report === report)
assert.throws(() => interpretReply({ ...reply, plan: { items: [] }, report }, a01, remodel))
const normalized = interpretReply({ ...reply, commands: ['убери кресло', 'пересчитай'] }, a01, remodel)
assert.ok('actions' in normalized)
assert.deepEqual(normalized.actions.map(a => a.type), ['removeFurniture', 'recalc'])
assert.throws(() => interpretReply({ ...reply, plan: remodel, report: { ...report, valid: false }, message: 'Нет прохода' }, a01, remodel), /Нет прохода/)
assert.throws(() => interpretReply({ ...reply, commands: ['добавь диван', 'не знаю'] }, a01, remodel))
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

// Конструктор: те же черновики, которые уходят из PlanDrawer по событию done.
import { finishDraft, moveVertex, opening, rectangle, reshape, type Draft } from '../src/drawer.ts'
import { signedArea } from '../src/geometry.ts'

const studio: Draft = {
  outline: rectangle(600, 450), closed: true, entry: [250, 0, 340, 0], windows: [], walls: [],
}
const built = finishDraft(studio, 'Студия')
assert.ok('apt' in built)
assert.deepEqual(built.apt, {
  id: 'MY', name: 'Студия', outline: [[0, 0], [600, 0], [600, 450], [0, 450]],
  entry: [250, 0, 340, 0], windows: [], walls: [], furniture: [], wishes: [],
})

// По часовой стрелке, со смещением. Площадь 6 × 4,5 минус ниша 2 × 2.
const corner: Draft = {
  ...studio, outline: [[100, 50], [100, 500], [500, 500], [500, 300], [700, 300], [700, 50]],
  entry: [350, 50, 440, 50], windows: [[100, 150, 100, 270]],
}
const lPlan = finishDraft(corner, 'С нишей')
assert.ok('apt' in lPlan)
assert.equal(signedArea(lPlan.apt.outline), 230000)
assert.deepEqual(lPlan.apt.entry, studio.entry)
assert.deepEqual(lPlan.apt.windows, [[0, 100, 0, 220]])
assert.equal(computeRooms(lPlan.apt, wallsFor(lPlan.apt, 'base')).rooms[0].area, 23)

const partition: Draft['walls'][number] = {
  line: [200, 0, 200, 450], door: opening([200, 0, 200, 450], 90), load_bearing: true,
}
const divided = reshape({ ...studio, walls: [partition] }, moveVertex(studio.outline, true, 2, [600, 500]))
const two = finishDraft(divided, 'Две комнаты')
assert.ok('apt' in two)
assert.deepEqual(two.apt.walls, [{ ...partition, id: 'w1', line: [200, 0, 200, 500], door: [200, 210, 200, 300] }])
assert.deepEqual(computeRooms(two.apt, wallsFor(two.apt, 'base')).rooms.map(room => room.area), [10, 20])

function rejectDraft(changes: Partial<Draft>, reason: RegExp) {
  const result = finishDraft({ ...studio, ...changes }, 'Ошибка')
  assert.ok('error' in result)
  assert.match(result.error, reason)
}
rejectDraft({ closed: false }, /Замкните/)
rejectDraft({ outline: rectangle(1010, 450) }, /1000/)
rejectDraft({ outline: [[0, 0], [600, 0], [600, 450], [200, 450], [200, -50], [0, -50]] }, /пересекаться/)
rejectDraft({ entry: null }, /Вход/)
rejectDraft({ entry: [250, 0, 350, 0] }, /90 см/)
rejectDraft({ entry: [250, 10, 340, 10] }, /наружной/)
rejectDraft({ windows: [[60, 450, 160, 450], [150, 450, 180, 450]] }, /пересекаться/)
rejectDraft({ windows: [[200, 0, 280, 0]] }, /пересекаться/)
rejectDraft({ windows: [[200, 100, 280, 100]] }, /наружной/)
rejectDraft({ walls: [{ ...partition, door: [200, 0, 200, 90] }] }, /проёма/)
rejectDraft({ walls: [{ ...partition, door: [200, 10, 200, 140] }] }, /проёма/)
rejectDraft({ walls: [{ ...partition, line: [200, 0, 200, 400] }] }, /свободный конец/)
rejectDraft({ walls: [{ ...partition, line: [200, 0, 200, 460] }] }, /внутри/)
rejectDraft({ walls: [partition], entry: [200, 0, 290, 0] }, /касаться/)
rejectDraft({ walls: Array(4).fill(partition) }, /трёх/)
console.log('drawer ok')
