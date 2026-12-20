// In the preview browser console: await import('./print-plan.test.mjs')
import {planImage} from './print-plan.js'
import batch from '../docs/Metrazh_Start_Data/batch.json' with {type:'json'}
import results from '../results.json' with {type:'json'}

const a=batch.apartments.find(a=>a.id==='A05'),plan=results.results.find(p=>p.id===a.id)
const assert=(ok,message)=>{if(!ok)throw Error(message)}
async function sample(variant,format,furniture){
 const image=await planImage({a,plan,variant,format,furniture,dimensions:false})
 assert(image.type===`image/${format}`,'Incorrect format')
 const bitmap=await createImageBitmap(image),canvas=document.createElement('canvas')
 canvas.width=bitmap.width;canvas.height=bitmap.height
 assert(canvas.width===3000,'Wrong resolution')
 const ctx=canvas.getContext('2d')
 ctx.drawImage(bitmap,0,0);bitmap.close()
 const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data
 const dark=(x,y)=>pixels[4*(y*canvas.width+x)]<200
 assert(!dark(0,0)&&pixels[3]===255,'Expected white paper')
 let edge=0
 while(edge<1500&&!dark(edge,canvas.height>>1))edge++
 // Locate the centre of the first outer wall.
 let end=edge
 while(end<1500&&dark(end,canvas.height>>1))end++
 const scale=(3000-edge-end)/920
 return (x,y)=>dark(Math.round(1500+(x-460)*scale),Math.round(canvas.height/2+(340-y)*scale))
}
const base=await sample('base','png',false),changed=await sample('remodel','jpeg',false)
assert(base(350,150)&&changed(350,150),'Existing partition')
assert(!base(25,240)&&changed(25,240),'New partition')
const [doorStart,,doorEnd]=plan.remodel.add[0].door
assert(!changed((doorStart+doorEnd)/2,240),'New doorway')
assert(base(560,200)&&changed(560,200),'Bearing wall')
const furnished=await sample('base','png',true)
const bed=plan.base.items.find(it=>it.id==='B')
assert(Array.from({length:50},(_,i)=>bed.x+15+i).some(x=>furnished(x,bed.y+80)&&!base(x,bed.y+80)),'Rotated bed')
