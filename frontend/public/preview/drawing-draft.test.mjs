// Run with Node and Playwright available on NODE_PATH. Optional local drawings, then a negative photo.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'

const require=createRequire(import.meta.url)
try {require.resolve('playwright')} catch(error){
  if(process.argv.length>2)throw error
  console.warn('Skipping drawing browser checks: set NODE_PATH to a directory containing Playwright')
  process.exit(0)
}
const {chromium}=require('playwright')
const browser=await chromium.launch({channel:'chrome'})
try {
  const page=await browser.newPage({viewport:{width:390,height:844}})
  const src=readFileSync(new URL('./drawing-draft.js',import.meta.url),'base64')
  const run=(url,hints)=>page.evaluate(async ([src,url,hints])=>{
    const {drawingDraft}=await import('data:text/javascript;base64,'+src)
    return drawingDraft(url,hints)
  },[src,url,hints])
  const [blank,grid,example]=await page.evaluate(()=>{
    const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d')
    canvas.width=600; canvas.height=400
    const blank=canvas.toDataURL()
    ctx.lineWidth=8
    ctx.strokeRect(50,50,500,300)
    ctx.fillRect(196,50,8,300)
    const grid=canvas.toDataURL()
    ctx.clearRect(196,60,8,280)
    ctx.fillRect(196,50,8,90); ctx.fillRect(196,190,8,160)
    ctx.clearRect(320,40,50,20)
    return [blank,grid,canvas.toDataURL()]
  })
  const files=process.argv.slice(2)
  for(const [i,path] of files.entries()){
    const draft=await run('data:image/'+(path.endsWith('.png')?'png':'jpeg')+';base64,'+readFileSync(path,'base64'))
    console.log(JSON.stringify(draft))
    assert.equal(Boolean(draft),i<files.length-1)
    if(draft){
      assert.ok(draft.walls.length>0&&draft.walls.length<=12)
      assert.deepEqual(draft.furniture,[])
      for(const line of [draft.entry,...draft.walls.flatMap(w=>[w.line,w.door])]){
        const [x,y,u,v]=line
        assert.ok(line.every(n=>n>=0&&n<=2000&&n%10===0))
        assert.ok((x===u&&y<v)||(x<u&&y===v))
      }
    }
  }
  assert.equal(await run(blank),null)
  assert.equal(await run(grid),null)
  assert.equal(await run('data:image/png;base64,abc'),null)
  const draft=await run(example)
  assert.equal(draft.walls.length,1)
  assert.equal(draft.furniture.length,0)
  const width=Math.max(...draft.outline.map(([x])=>x))
  assert.ok(Math.abs(draft.walls[0].line[0]/width-.3)<.02)
  assert.ok(Math.abs(draft.entry[0]/width-.54)<.03)
  const scaled=await run(example,{area:60})
  assert.deepEqual(scaled.outline,[[0,0],[1000,0],[1000,600],[0,600]])
  const hints={outline:scaled.outline,entry:[0,200,0,290],windows:[[200,600,450,600],[1000,100,1000,250]]}
  const mapped=await run(example,hints)
  assert.deepEqual(mapped.entry,hints.entry)
  assert.deepEqual(mapped.windows,[[310,600,450,600],hints.windows[1]])
  assert.deepEqual(await run(example,{area:-10}),draft)
} finally { await browser.close() }
