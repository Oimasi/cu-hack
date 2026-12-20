import test from 'node:test'
import assert from 'node:assert/strict'

test('Правки состава затрагивают только «После» и применяются целиком', async () => {
 const input={},hint={classList:{toggle(){}},append(){}}
 const form={elements:[input,{setAttribute(){}},{}],querySelector:()=>hint}
 globalThis.document={head:{append(){}},createElement:t=>t==='form'?form:{setAttribute(){}},querySelector:()=>({after(){}})}
 globalThis.window={}
 const {setupCommand}=await import('./public/preview/command.js')
 const piece=(id,name=id,w=100)=>({id,name,size:[w,60],required:true})
 const plan=list=>({add:[],remove:[],items:list.map(({id},i)=>({id,x:i*200,y:0,angle:0}))})
 const furniture=['bed','table','chair'].map(id=>piece(id))
 const keep={id:'window',type:'near_window',items:['table']}
 const wishes=[keep,{id:'pair',type:'same_room',items:['table','chair']}]
 const report=list=>({valid:true,violations:[],wishes:list.map(({id})=>({id,met:true,message:'Выполнено'}))})
 const original={a:{id:'A',name:'Студия',outline:[[0,0],[800,0],[800,500],[0,500]],entry:[350,500,450,500],
  windows:[[200,0,320,0]],walls:[],furniture,wishes},
  result:{id:'A',base:{items:plan(furniture).items},remodel:plan(furniture)},reports:{base:report(wishes),remodel:report(wishes)},
  appearances:{bed:{hex:'#123456'},table:{product:{}},chair:{product:{}}}}
 const snapshot=structuredClone(original),job={original,work:structuredClone(original)}
 let calls=0,sizes
 const command=setupCommand({phone:{variant:()=>null},editing:()=>false,message:e=>e.message,
  applied(j,v,swatches,resized){calls++;sizes=[...resized.keys()]}})
 const requests=[]
 async function submit(list,p=plan(list),updated=[keep]){
  command.update(job)
  input.value='Измени расстановку';input.oninput()
  globalThis.fetch=async(url,{body})=>{
   requests.push(JSON.parse(body))
   return {ok:true,json:async()=>({apartment:{...original.a,furniture:list,wishes:updated},plan:p,
    message:'Готово',commands:[],colors:[],color:null,estimate:false,report:report(updated)})}
  }
  await form.onsubmit({preventDefault(){}})
 }
 const next=[piece('bed','Диван'),piece('table','table',120),piece('left'),piece('right')]
 await submit(next)
 assert.equal(calls,1,hint.textContent)
 assert.deepEqual(sizes,['table'])
 assert.deepEqual(job.work.a.furniture,next)
 assert.deepEqual(Object.keys(job.work.appearances),['table'])
 const second=next.slice(0,3)
 await submit(second)
 assert.deepEqual(requests[1].apartment,{...original.a,furniture:next,wishes:[keep]})
 assert.deepEqual(requests[1].plan,plan(next))
 assert.deepEqual(job.work.a.wishes,[keep])
 assert.equal(calls,2,hint.textContent)
 const saved=structuredClone(job.work)
 await submit(next,plan(next),wishes)
 await submit(next,plan(next),[keep,keep])
 await submit(next,plan(next),[{...keep,type:'same_room'}])
 await submit(next,plan(next),[{...keep,type:'unknown'}])
 await submit(next,plan(next),[{...keep,type:'same_room',items:['table','table']}])
 await submit(next.slice(1),plan(next))
 await submit(next,plan(next.slice(1)))
 await submit([next[0],next[0]],undefined,[])
 await submit([piece('bad','bad',-10)],undefined,[])
 assert.equal(calls,2)
 assert.deepEqual(job.work,saved)
 await submit([],undefined,[])
 assert.equal(calls,3,hint.textContent)
 assert.deepEqual(job.work.a.wishes,[])
 assert.deepEqual(job.work.a.furniture,[])
 assert.deepEqual(job.work.appearances,{})
 assert.deepEqual(job.work.result.base,snapshot.result.base)
 assert.deepEqual(original,snapshot)
})
