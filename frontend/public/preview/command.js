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

export function setupCommand({phone,variants,names,message,editing,changeVariant,applied}){
 const form=document.createElement('form')
 form.id='command';form.hidden=true
 form.innerHTML=`<div>
  <select aria-label="Вариант для правки">${variants.map((v,i)=>`<option value="${v}">${names[i]}</option>`).join('')}</select>
  <input aria-label="Что изменить?" placeholder="Что изменить?" autocomplete="off" required>
  <button type="button" aria-label="Надиктовать правку" title="Надиктовать правку"><svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" fill="none" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 7v4m-4 0h8"/></svg></button>
  <button class="primary" aria-label="Применить правку" title="Применить правку">↑</button>
 </div><span role="status"></span>`
 document.querySelector('#tools').after(form)
 const [select,input,mic,send]=form.elements,status=form.lastElementChild
 const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition
 mic.hidden=!Recognition
 const drafts=new WeakMap()
 let job,draft,rec
 function paint(){
  input.value=draft.text
  input.readOnly=!!rec
  send.disabled=!!rec||!!draft.pending||!input.value.trim()
  mic.disabled=!!draft.pending
  mic.setAttribute('aria-pressed',!!rec)
  status.classList.toggle('warning',!!draft.error)
  status.textContent=rec?'Слушаю…':draft.pending?'Проверяем расстановку…':draft.error||draft.message||''
 }
 function update(j){
  job=j
  const work=j.live?null:j.work
  for(const opt of select.options)opt.disabled=!Array.isArray(work?.result[opt.value]?.items)
  const first=[...select.options].find(o=>!o.disabled)
  form.hidden=!first
  let next
  if(first){
   if(!drafts.has(work))drafts.set(work,{})
   const state=drafts.get(work)
   const v=phone.variant()||state.variant||first.value
   select.value=state.variant=select.querySelector(`[value=${v}]`).disabled?first.value:v
   next=state[select.value]??={text:''}
  }
  if(next!==draft){
   const old=rec;rec=null;old?.abort()
   draft=next
   if(draft)paint()
  }
 }
 select.onchange=()=>{
  drafts.get(job.work).variant=select.value
  changeVariant(select.value)
 }
 input.oninput=()=>{draft.text=input.value;paint()}
 mic.onclick=()=>{
  if(rec){rec.stop();return}
  try{
   const r=rec=new Recognition()
   r.lang='ru-RU'
   r.onresult=e=>{if(rec===r)draft.text=[draft.text,e.results[0][0].transcript].join(' ').trim()}
   r.onerror=()=>{if(rec===r)draft.error='Не удалось распознать речь. Введите правку текстом.'}
   r.onend=()=>{if(rec===r){rec=null;paint()}}
   draft.error='';r.start()
  }catch{rec=null;draft.error='Не удалось включить микрофон'}
  paint()
 }
 form.onsubmit=async e=>{
  e.preventDefault()
  if(send.disabled||editing())return
  const j=job,work=j.work,d=draft,variant=select.value,text=d.text,check=work.checks?.[variant]
  if(phone.variant()&&phone.variant()!==variant)changeVariant(variant)
  const payload=()=>JSON.stringify({text:text.trim(),apartment:work.a,variant,plan:work.result[variant]})
  const body=payload()
  d.pending=true;d.error=d.message='';paint()
  try{
   const response=await fetch('/api/edit',{method:'POST',headers:{'Content-Type':'application/json'},body,signal:AbortSignal.timeout(60000)})
   const data=await response.json().catch(()=>null)
   if(!response.ok)throw Error(data?.detail?.message||`Не удалось применить правку (HTTP ${response.status})`)
   if(!data||typeof data.message!=='string'||!data.message.trim())throw Error('Нет объяснения от сервера. Повторите запрос.')
   const {plan,report}=data
   if(plan===null&&report===null){d.message=data.message;return}
   if(j.work!==work||j.live||check!==work.checks?.[variant]||payload()!==body||(job===j&&editing()))throw Error('Правка не применена. Проверьте текущий план и повторите запрос.')
   if(!valid(plan,report,work.a,variant))throw Error('Не удалось подтвердить корректность плана. Правка не применена.')
   // История ручных перемещений на телефоне хранит индексы, а не id.
   const before=work.result[variant].items,byId=new Map(plan.items.map(i=>[i.id,i]))
   if(before.length===byId.size&&before.every(i=>byId.has(i.id)))plan.items=before.map(i=>byId.get(i.id))
   else{
    j.work={...work}
    drafts.set(j.work,drafts.get(work))
   }
   work.checks?.[variant]?.abort()
   if(work.fail)work.fail[variant]=''
   work.result[variant]=plan;work.reports[variant]=report;j.dirty=true
   if(d.text===text)d.text=''
   d.message=data.message
   applied(j,variant)
  }catch(err){d.error=message(err)}
  finally{d.pending=false;if(d===draft)paint()}
 }
 return {update}
}
