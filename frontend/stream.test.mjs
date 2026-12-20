import test from 'node:test'
import assert from 'node:assert/strict'
import {solve} from './public/preview/api.js'

test('Оба проверенных плана получены, дублирующий done потерян', async t=>{
 const apartment={id:'photo'},plan={items:[]},report={valid:true}
 const events=[{type:'apartment',apartment},{type:'variant',variant:'base',plan,report},
  {type:'variant',variant:'remodel',plan:{...plan,add:[],remove:[]},report,warnings:['Допущение']}]
 t.mock.method(globalThis,'fetch',async()=>new Response(events.map(e=>JSON.stringify(e)+'\n').join('')))
 const data=await solve({text:'комната'},new AbortController().signal,()=>{},'interpret')
 assert.deepEqual(data.warnings,['Допущение'])
 assert.deepEqual(data.result.remodel,events[2].plan)
 assert.deepEqual(data.apartment,apartment)
 events.splice(1,1)
 await assert.rejects(solve({text:'комната'},new AbortController().signal,()=>{},'interpret'),/прерван/)
})
