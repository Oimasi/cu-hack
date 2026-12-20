// node navigation.test.mjs
import assert from 'node:assert/strict'
import {navigation} from './walk.js'

const {free,move}=navigation([[0,0],[760,0],[760,540],[0,540]],[
  [336,0,8,180],[336,270,8,270],[340,0,200,160,'item']
])
const p={x:100,y:100}
move(p,500,0)
assert.ok(p.x<=319 && p.x>=313) // Перегородка
move(p,0,125)
move(p,150,0)
assert.ok(p.x>440 && free(p.x,p.y)) // Дверной проём
move(p,0,-200)
assert.ok(p.y>=177 && p.y<183) // Кровать
move(p,700,0)
assert.ok(p.x<=743 && p.x>=737) // Внешний контур
assert.equal(navigation([[0,0],[100,0],[100,200],[50,200],[50,100],[0,100]],[]).free(25,150),false)
