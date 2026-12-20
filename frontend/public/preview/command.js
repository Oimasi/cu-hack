import {openEstimate} from './estimate.js'

const css=document.createElement('link')
css.rel='stylesheet'
css.href=new URL('./command.css',import.meta.url).href
document.head.append(css)

function valid(plan,report,apartment,variant){
 if(report?.valid!==true||!Array.isArray(report.violations)||report.violations.length||
    !Array.isArray(report.wishes)||!report.wishes.every(w=>typeof w?.id==='string'&&typeof w.met==='boolean'&&typeof w.message==='string'))return false
 const grid=n=>Number.isSafeInteger(n)&&Math.abs(n)<=10000&&n%10===0
 const line=l=>Array.isArray(l)&&l.length===4&&l.every(grid)
 if(variant==='remodel'&&(!Array.isArray(plan?.remove)||!plan.remove.every(id=>apartment.walls.some(w=>w.id===id&&!w.load_bearing))||
    !Array.isArray(plan.add)||!plan.add.every(w=>line(w?.line)&&line(w.door))))return false
 const ids=new Set(apartment.furniture.map(f=>f.id))
 return !plan?.reason&&Array.isArray(plan?.items)&&plan.items.every(i=>ids.delete(i?.id)&&grid(i.x)&&grid(i.y)&&[0,90,180,270].includes(i.angle))&&
  apartment.furniture.every(f=>!f.required||!ids.has(f.id))
}

function catalog(a,next,plan,resized,removed){
 const list=next.furniture,old=new Map(a.furniture.map(f=>[f.id,f]))
 if(next.id!==a.id||!Array.isArray(list)||list.length>14||
    new Set(list.map(f=>f?.id)).size!==list.length||!Array.isArray(plan?.items))return null
 const text=s=>typeof s==='string'&&s.trim()&&s.length<=500
 const furniture=[]
 let changed=list.length!==old.size
 for(const f of list){
  if(!text(f?.id)||!text(f.name)||typeof f.required!=='boolean'||!Array.isArray(f.size)||f.size.length!==2||
     !f.size.every(n=>Number.isInteger(n)&&n>0&&n<=10000&&n%10===0))return null
  const prev=old.get(f.id)
  if(!prev||prev.name!==f.name||String(prev.size)!==String(f.size)){
   if(!plan.items.some(i=>i?.id===f.id))return null
   if(prev&&prev.name!==f.name)removed.add(f.id)
   else if(prev)resized.set(f.id,f.size)
   changed=true
  }
  if(prev?.required!==f.required)changed=true
  old.delete(f.id)
  furniture.push({id:f.id,name:f.name,size:f.size,required:f.required})
 }
 for(const id of old.keys())removed.add(id)
 if(!Array.isArray(next.wishes)||next.wishes.length>8)return null
 const ids=new Set(furniture.map(f=>f.id)),seen=new Set(),wishes=[]
 for(const w of next.wishes){
  if(!text(w?.id)||seen.has(w.id)||!['near_window','same_room','separate','exclusive_room'].includes(w.type)||
     !Array.isArray(w.items)||!w.items.length||new Set(w.items).size!==w.items.length||
     !w.items.every(id=>ids.has(id)))return null
  if(w.type!=='exclusive_room'&&w.items.length!==(w.type==='near_window'?1:2))return null
  seen.add(w.id)
  wishes.push({id:w.id,type:w.type,items:w.items})
 }
 return changed||JSON.stringify(wishes)!==JSON.stringify(a.wishes)?{...a,furniture,wishes}:a
}

export function setupCommand({phone,message,editing,changeVariant,applied}){
 const form=document.createElement('form')
 form.id='command';form.hidden=true
 form.innerHTML=`<div>
  <span class="spark" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5l1.9 5.6 5.6 1.9-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.9zM19 15l.9 2.1 2.1.9-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z"/></svg></span>
  <input aria-label="Что изменить?" placeholder="Что изменить?" aria-describedby="command-hint" maxlength="800" autocomplete="off" required>
  <button type="button" aria-label="Надиктовать правку" title="Надиктовать правку"><svg width="21" height="21" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" fill="none" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 7v4m-4 0h8"/></svg></button>
  <button class="primary" aria-label="Применить правку" title="Применить правку"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5m-6 6 6-6 6 6"/></svg></button>
 </div><span id="command-hint" role="status"></span>`
 document.querySelector('#tools').after(form)
 const [input,mic,send]=form.elements,status=form.querySelector('#command-hint')
 const variant='remodel'
 input.placeholder='Что изменить? Например, «больше места»'
 const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition
 mic.hidden=!Recognition
 const drafts=new WeakMap()
 let job,draft,rec,hideTimer
 function paint(){
  input.value=draft.text
  input.readOnly=!!rec
  send.disabled=!!rec||!!draft.pending||!input.value.trim()
  mic.disabled=!!draft.pending
  mic.setAttribute('aria-pressed',!!rec)
  status.classList.toggle('warning',!!draft.error)
  status.textContent=rec?'Слушаю…':draft.pending?'Проверяем правку…':draft.error||draft.message||''
  clearTimeout(hideTimer)
  if(!rec&&!draft.pending&&status.textContent){
   const x=document.createElement('button');x.type='button';x.className='hint-close';x.setAttribute('aria-label','Закрыть');x.textContent='×'
   const d=draft;const close=()=>{d.error=d.message='';if(d===draft)paint()}
   x.onclick=close;status.append(x)
   hideTimer=setTimeout(close,5000)
  }
 }
 function update(j){
  job=j
  const work=j.live?null:j.work
  form.hidden=!Array.isArray(work?.result.remodel?.items)
  let next
  if(!form.hidden){
   if(!drafts.has(work))drafts.set(work,{text:'',history:[]})
   next=drafts.get(work)
  }
  if(next!==draft){
   const old=rec;rec=null;old?.abort()
   draft=next
   if(draft)paint()
  }
 }
 input.oninput=()=>{draft.text=input.value;draft.message=draft.error='';paint()}
 mic.onclick=()=>{
  if(rec){rec.stop();return}
  try{
   const r=rec=new Recognition()
   r.lang='ru-RU'
   r.onresult=e=>{if(rec===r)draft.text=[draft.text,e.results[0][0].transcript].join(' ').trim().slice(0,800)}
   r.onerror=()=>{if(rec===r)draft.error='Не удалось распознать речь. Введите правку текстом.'}
   r.onend=()=>{if(rec===r){rec=null;paint()}}
   draft.error='';r.start()
  }catch{rec=null;draft.error='Не удалось включить микрофон'}
  paint()
 }
 form.onsubmit=async e=>{
  e.preventDefault()
  if(send.disabled||editing())return
  const j=job,work=j.work,d=draft,text=d.text,check=work.checks?.[variant]
  if(phone.variant()&&phone.variant()!==variant)changeVariant(variant)
  const payload=()=>JSON.stringify({text:text.trim(),history:d.history,apartment:work.a,variant,plan:work.result[variant]})
  function remember(reply){
   d.history=[...d.history,{request:text.trim(),reply:reply.slice(0,500)}].slice(-4)
   if(d.text===text)d.text=''
  }
  const body=payload()
  const finishes=()=>JSON.stringify([work.wallColor,work.appearances])
  const initial=finishes()
  d.pending=true;d.error=d.message='';d.swatches=[];paint()
  try{
   const response=await fetch('/api/edit',{method:'POST',headers:{'Content-Type':'application/json'},body,signal:AbortSignal.timeout(60000)})
   const data=await response.json().catch(()=>null)
   if(!response.ok)throw Error(data?.detail?.message||`Не удалось применить правку (HTTP ${response.status})`)
   if(!data||typeof data.message!=='string'||!data.message.trim())throw Error('Нет объяснения от сервера. Повторите запрос.')
   const {plan=null,report=null,color,colors=[],estimate=false,commands=[],apartment}=data
   if(job!==j||j.work!==work||j.live||check!==work.checks?.[variant]||payload()!==body||editing()||initial!==finishes())throw Error('Правка не применена. Проверьте текущий план и повторите запрос.')
   const invalid=Error('Некорректный ответ сервера. Правка не применена.')
   if(!Array.isArray(commands)||!commands.every(c=>typeof c==='string')||typeof estimate!=='boolean')throw invalid
   if(!Array.isArray(colors)||colors.length>15||(plan===null)!==(report===null))throw invalid
   const paints=color==null?colors:[color,...colors]
   if(plan===null&&!paints.length){
    if(apartment!=null||estimate&&commands.length)throw invalid
    if(estimate)openEstimate()
    if(estimate||data.message.trim().endsWith('?'))remember(data.message)
    d.message=data.message;return
   }
   const resized=new Map(),removed=new Set()
   const a=apartment==null?work.a:catalog(work.a,apartment,plan,resized,removed)
   if(!a||estimate||(!plan&&commands.length)||(plan!==null&&!valid(plan,report,a,variant)))throw invalid
   const previous=work.result[variant],before=previous.items,after=plan?.items??before
   const byId=new Map(after.map(i=>[i.id,i])),old=new Map(before.map(i=>[i.id,i]))
   const palette=new Map()
   for(const paint of paints){
    const {id,hex}=paint||{}
    if(typeof hex!=='string'||!/^#[\da-f]{6}$/i.test(hex)||id!==null&&!byId.has(id))throw invalid
    palette.set(id,hex.toUpperCase())
   }
   for(const [id,hex] of palette){
    const current=id===null?work.wallColor??'#f1ece2':removed.has(id)?null:work.appearances?.[id]?.hex
    if(current?.toUpperCase()!==hex)d.swatches.push({id,hex})
   }
   const added=after.filter(i=>!old.has(i.id)).length
   const changed=a!==work.a||added||before.some(i=>{
    const next=byId.get(i.id)
    return !next||i.x!==next.x||i.y!==next.y||i.angle!==next.angle
   })||plan&&variant==='remodel'&&['add','remove'].some(k=>JSON.stringify(plan[k])!==JSON.stringify(previous[k]))
   if(!changed&&!d.swatches.length){d.message='Без изменений';return}
   // История ручных перемещений на телефоне хранит индексы, а не id.
   if(changed){
    for(const i of before)if(!byId.has(i.id))removed.add(i.id)
    for(const id of removed)delete work.appearances?.[id]
    if(before.every(i=>byId.has(i.id)))plan.items=[...before.map(i=>byId.get(i.id)),...after.filter(i=>!old.has(i.id))]
    else{
     j.work={...work}
     drafts.set(j.work,drafts.get(work))
    }
    j.work.a=a
    work.checks?.[variant]?.abort()
    if(work.fail)work.fail[variant]=''
    work.result[variant]=plan;work.reports[variant]=report
   }
   j.dirty=true
   remember(data.message)
   d.message=data.message
   const confirmation=d.message
   setTimeout(()=>{if(d.message===confirmation&&!d.pending){d.message='';if(d===draft)paint()}},3000)
   applied(j,variant,d.swatches,resized)
  }catch(err){d.error=message(err)}
  finally{d.pending=false;if(d===draft)paint()}
 }
 return {update}
}
