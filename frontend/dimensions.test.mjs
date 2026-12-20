import test from 'node:test'
import assert from 'node:assert/strict'
import {metres} from './public/preview/plans.js'

test('Размеры на плане переводятся из сантиметров в метры с двумя знаками', () => {
  assert.equal(metres(760), '7,60 м')
  assert.equal(metres(540), '5,40 м')
  assert.equal(metres(1000), '10,00 м')
})
