import {readUploads,saveUploads,addUploads,samePlan} from './uploads.js'
import {plan,esc} from './plans.js'
import {draft,phase} from './loading.js'
import {solve,validate} from './api.js'
import {edit,types} from './editor.js'
import {mountStart} from './start.js'
import {setupView} from './view.js'
import {mobile} from './mobile.js'
import {setupProduct} from './product.js'
import {setupCommand} from './command.js'
import {updateEstimate} from './estimate.js'
import {updateProposal} from './proposal.js'
import {updateRedraw} from './redraw.js'
import {reviewPlan} from './review-plan.js'
import {setupCollection,unsaved} from './collection.js'
import {setupExport} from './export-menu.js'

const $=s=>document.querySelector(s), variants=['base','remodel'], names=['Без перепланировки','Перепланировка']
let jobs=[],active,controller,selected,zoom=100,drag,busy=false
const current=()=>active?.live||active?.work
const sourceFor=(v,data=current())=>v==='base'&&active?.original?active.original:data
const phone=mobile({move,finish:clearSelection,
 undo(step){selected={v:step.v,i:step.i};Object.assign(active.work.result[step.v].items[step.i],step.pose);check(step.v)},
 dirty:()=>jobs.some(unsaved),changed:()=>active?.dirty,dragging:()=>!!drag})
const label=j=>j.error?'Ошибка':j.phase||(!j.work?'В очереди':j.original.result.base.reason||j.work.result.remodel.reason?'Есть отказ':'Готово')
const message=e=>e.name==='TimeoutError'?'Сервер не ответил за 60 секунд':e.name==='TypeError'?'Не удалось получить данные сервера':e.message

function setMode(mode){
 document.body.dataset.mode=mode
 for(const b of $('#mode').children)b.setAttribute('aria-pressed',b.value===mode)
 phone.setMode(mode==='3d')
}
let initialMode='3d'
try{if(localStorage.getItem('metrazh.view')==='plan')initialMode='plan'}catch{}
setMode(initialMode)
$('#mode').onclick=e=>{
 const mode=e.target.value
 if(!mode||mode===document.body.dataset.mode||drag)return
 setMode(mode)
 try{localStorage.setItem('metrazh.view',mode)}catch{}
 if(active)render(true)
}

function progress(){
 view.refresh()
 const ready=jobs.filter(j=>j.original).length,errors=jobs.filter(j=>j.error).length
 const source=active?.source||(group==='examples'?'Примеры':'')
 const status=$('#progress')
 if(sourceButton.textContent!==(source||'')){
  sourceButton.textContent=source||''
  status.replaceChildren(...(source?[sourceButton]:[]))
 }
 if(active?.source){
  const count=active.fileCount??uploads.filter(j=>j.source===source).length
  const label=' · Квартир в файле: '+count
  if(fileCount.textContent!==label)fileCount.textContent=label
  if(!fileCount.isConnected)sourceButton.after(fileCount)
 }else fileCount.remove()
 status.classList.toggle('calculating',busy)
 if(errors){
  errorCount.textContent=(source?' · ':'')+'Ошибок: '+errors
  if(!errorCount.isConnected)status.append(errorCount)
 }else errorCount.remove()
 $('#save').disabled=!jobs.length||ready!==jobs.length
 $('#edit').disabled=busy||!active?.work
 $('#replay').disabled=!active?.work||!!active.live
 $('#share').disabled=$('#replay').disabled
 $('#reset').hidden=!active?.dirty
 $('#reset').disabled=!!active?.live
 jobs.forEach((j,i)=>{
  const b=$('nav').children[i],state=label(j),a=j.live?.a||j.work?.a||j.input
  b.title=[a.id,a.name].filter(Boolean).join(' · ')||'Новая квартира'
  if(state!=='Готово')b.title+=' · '+state
  b.setAttribute('aria-label',b.title)
  b.querySelector('span').textContent=j.endpoint?'Проект':a.id||'Проект'
  b.querySelector('small').textContent=[a.name,j.source].filter(Boolean).join(' · ')
  b.setAttribute('aria-busy',!!j.phase||(!j.work&&!j.error))
  if(j===active){
   const trigger=$('#apartments summary')
   trigger.querySelector('span').textContent=j.source?(a.name||j.source):a.id||'Проект'
   trigger.setAttribute('aria-label','Выбрать квартиру, '+b.title)
   trigger.classList.toggle('warning',!!j.error||state==='Есть отказ')
   trigger.setAttribute('aria-busy',b.getAttribute('aria-busy'))
  }
  b.classList.toggle('failed',!!j.error);b.classList.toggle('pending',!!j.phase);b.setAttribute('aria-current',j===active)
  b.classList.toggle('waiting',!j.work&&!j.phase&&!j.error);b.classList.toggle('partial',state==='Есть отказ')
  if(j.work&&!b.querySelector('svg'))b.insertAdjacentHTML('afterbegin',plan(j.work.a,{},false,true))
 })
 const photo=active.endpoint==='interpret'&&active.retry?.image&&!active.original
 const estimate=photo&&active.errorCode==='missing_data'&&!active.retry.allow_estimates
 $('#error').innerHTML=active.error?`${esc(active.error)} <button id="retry" ${busy?'disabled':''}>${estimate?'Оценить по фото':'Повторить'}</button>${photo?'<button id="revise-photo">Уточнить размеры или добавить фото</button>':''}`:''
 if($('#retry'))$('#retry').onclick=()=>run([active],estimate?{...active.retry,allow_estimates:true}:active.retry)
 if($('#revise-photo'))$('#revise-photo').onclick=()=>home.show()
}
function choose(j){
 $('main').classList.toggle('back',jobs.indexOf(j)<jobs.indexOf(active))
 active=j;remember();selected=drag=null;scale(100);progress();render(true)
}
async function run(list,edited){
 const {signal}=controller;busy=true
 for(const j of list){
  const a=edited||j.input
  const endpoint=j.original?'custom':j.endpoint||'solve'
  j.phase='Отправляем данные';j.error='';j.retry=a;j.live={a:j.original&&a,result:{},reports:{}}
  if(active===j){selected=drag=null;render()}progress()
  try{
   const data=await solve(a,signal,m=>{
    if(signal.aborted)return
    if(m.type==='apartment'){
     j.live.a=m.apartment
    }
    j.phase=phase(j,m)
    if(['preview','variant'].includes(m.type)&&variants.includes(m.variant)){
     j.live.result[m.variant]=m.plan;j.live.reports[m.variant]=m.report
    }
    if(active===j)draft($('main'),j)
    if(m.type!=='preview')progress()
   },endpoint)
   if(signal.aborted)return
   const apartment=data.apartment||a
   if(data.apartment){
    j.input=apartment;j.retry=apartment
    const notes=data.warnings||[]
    if(notes.length)$('#notice').innerHTML=`<details ${apartment.id==='drawing'?'open':''}><summary>Проверить допущения · ${notes.length}</summary><ul>${notes.map(t=>`<li>${esc(t)}</li>`).join('')}</ul></details>`
   }
   if(!j.original)j.original={a:apartment,...data}
   j.dirty=j.original.a!==apartment;j.work=structuredClone({a:apartment,...data})
  }catch(e){if(signal.aborted)return;j.error=message(e);j.errorCode=e.code}
  j.live=null;j.phase='';progress();if(active===j)render()
 }
 busy=false;progress()
}
// Uploaded apartments have one owner. Examples are a filtered view plus the built-ins.
const uploads=readUploads()
let examples=[],group
function plans(key){
 return key==='examples'?[...examples,...uploads.filter(j=>j.inExamples)]:uploads.slice()
}
function remember(){
 try{
  if(!group){sessionStorage.removeItem('metrazh.session');return}
  sessionStorage.setItem('metrazh.session',JSON.stringify({group,index:jobs.indexOf(active)}))
 }catch{$('#notice').textContent='Не удалось запомнить выбранную квартиру.'}
}
function openPersonal(){
 if(!uploads.length)return
 display(plans('personal'),'personal',uploads.includes(active)?active:uploads[0])
}
function display(list,key,first){
 home.hide()
 controller?.abort();controller=new AbortController();busy=false
 $('#notice').textContent=''
 for(const j of jobs){j.live=null;j.phase=''}
 jobs=list;group=key
 $('#apartments').hidden=false
 $('nav').replaceChildren(...jobs.map(j=>{
  const b=document.createElement('button');b.innerHTML='<span></span><small></small>';b.onclick=()=>choose(j);return b
 }))
 choose(first)
 const pending=[first,...jobs.filter(j=>j!==first)].filter(j=>!j.work&&!j.error)
 if(pending.length)run(pending)
}
async function restore(){
 if(location.hash.startsWith('#plan='))return
 let last
 try{last=JSON.parse(sessionStorage.getItem('metrazh.session'))}catch{}
 if(!['personal','examples'].includes(last?.group))return
 if(last.group==='examples')return start(null,null,null,'examples',last.index).catch(()=>home.show())
 if(uploads.length)display(plans('personal'),'personal',uploads[last.index]||uploads[0])
}
async function start(file,endpoint,body,key='personal',index=1){
 try{
  if(endpoint){const job={input:body,endpoint};return display([job],null,job)}
  if(!file)key='examples'
  if(!file&&examples.length)return display(plans(key),key,examples[1]||examples[0])
  if(file?.size>5000000)throw Error('Файл больше 5 МБ')
   const batch=file?JSON.parse((await file.text()).replace(/^\uFEFF/,'')):await (await fetch('/docs/Metrazh_Start_Data/batch.json',{signal:AbortSignal.timeout(8000)})).json()
  const a=batch.apartments
   if(batch.version!==1||batch.unit!=='cm'||batch.grid!==10||!Array.isArray(a)||!a.length||a.length>10||a.some(x=>typeof x?.id!=='string'||!x.id.trim())||new Set(a.map(x=>x.id)).size!==a.length)throw Error('Нужен batch.json версии 1: от 1 до 10 квартир с разными ID, сетка 10 см.')
  const source=file?.name||''
  const rows=a.map(input=>({input,source,fileCount:a.length}))
  if(!file){
   examples=rows
   const list=plans(key)
   return display(list,key,list[index]||list[0])
  }
  const replaced=rows.map(j=>uploads.find(old=>samePlan(old,j)))
  if(replaced.some(old=>old&&unsaved(old))&&!confirm('Заменить планы с несохранёнными правками?'))return
  addUploads(uploads,rows,key==='examples')
  display(plans(key),key,rows[0])
  try{saveUploads(uploads)}catch{$('#notice').textContent='Не удалось сохранить планы в этом браузере.'}
  }catch(e){const msg=e instanceof SyntaxError?'Не удалось прочитать JSON. Проверьте файл.':message(e);$('#notice').textContent=msg;throw Error(msg)}
}
const fileCount=document.createElement('span')
fileCount.className='file-count'
const sourceButton=document.createElement('button'),errorCount=document.createElement('span')
sourceButton.title='Добавить JSON в текущий список'
sourceButton.onclick=()=>$('#open').click()
$('#open').onclick=()=>$('#file').click()
function addPlan(files){
 if(!files.length)return
 if(files.length!==1||!(/\.json$/i.test(files[0].name)||files[0].type==='application/json')){
  $('#notice').textContent='Выберите один файл планировки в формате JSON.'
  return
 }
 // start показывает ошибку в #notice и оставляет текущую квартиру открытой.
 start(files[0],null,null,group||'personal').catch(()=>{})
}
$('#file').onchange=e=>{addPlan(e.target.files);e.target.value=''}
const comparing=()=>active&&!document.querySelector('dialog[open]')
document.addEventListener('dragover',e=>{
 if(!comparing()||!e.dataTransfer.types.includes('Files'))return
 e.preventDefault()
 e.dataTransfer.dropEffect='copy'
 document.body.classList.add('importing-plan')
})
document.addEventListener('dragleave',e=>{
 if(!e.relatedTarget)document.body.classList.remove('importing-plan')
})
function receivePlan(e){
 document.body.classList.remove('importing-plan')
 const files=(e.dataTransfer||e.clipboardData)?.files
 if(!comparing()||e.defaultPrevented||!files?.length)return
 e.preventDefault()
 if(drag)return
 addPlan(files)
}
document.addEventListener('drop',receivePlan)
document.addEventListener('paste',receivePlan)
setupExport({currentJob:()=>active,downloadJSON})
function downloadJSON(){
 const link=document.createElement('a');link.download='results.json'
 link.href=URL.createObjectURL(new Blob([JSON.stringify({results:jobs.map(j=>j.original.result)},null,2)],{type:'application/json'}));link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000)
}
$('#edit').onclick=()=>edit(active.work.a,a=>run([active],a))
$('#reset').onclick=()=>{active.work=structuredClone(active.original);active.dirty=false;active.error='';selected=drag=null;render();progress()}

function describe(a,id){const f=a.furniture.find(x=>x.id===id);return f?`${f.name} (${id})`:id}
function report(data,v){
 const {a,reports,result}=data,r=reports[v],p=result[v]
 if(!a||!p||p.reason)return ''
 if(data.fail?.[v])return `<p class="warning">${esc(data.fail[v])} <button data-check="${v}">Проверить ещё раз</button></p>`
 if(!r)return ''
 return r.violations.slice(1).map(t=>`<p class="warning">${esc(t.items.map(id=>describe(a,id)).join(', '))} ${esc(t.message)}</p>`).join('')
}
function comparison(){
 const columns=variants.map((v,i)=>{
  const data=sourceFor(v)
  const plan=data.result[v],report=data.reports[v]
  const wishes=plan&&!plan.reason?report?.wishes:null
  return {title:names[i].replace('планиров','&shy;плани&shy;ров'),byId:new Map(wishes?.map(t=>[t.id,t]))}
 })
 const ids=new Set(columns.flatMap(c=>[...c.byId.keys()]))
 if(!ids.size)return ''
 const rows=[...ids].map(id=>{
  const a=sourceFor(columns[0].byId.has(id)?'base':'remodel').a
  const w=a.wishes.find(x=>x.id===id)
  const title=w?`${types[w.type]}: ${w.items.map(item=>describe(a,item)).join(', ')}`:id
  const cells=columns.map(c=>{
   const t=c.byId.get(id)
   if(!t)return '<td aria-label="Нет оценки">—</td>'
   const detail=t.met&&w?'':`<small>${esc(t.message)}</small>`
   return `<td class="${t.met?'met':'miss'}"><b role="img" aria-label="${t.met?'Выполнено':'Не выполнено'}">${t.met?'✓':'×'}</b>${detail}</td>`
  })
  return `<tr><th scope="row">${esc(title)}</th>${cells.join('')}</tr>`
 })
 return `<table><thead><tr><th scope="col">Пожелания</th>${columns.map(c=>`<th scope="col">${c.title}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`
}
function assemble(fig,items,old,from,elapsed,reverse){
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
 const speed=reverse ? 1.55 : 1.9
 const play=(el,frames,start,duration)=>{
  const delay=start*speed-elapsed
  if(delay+duration*speed>0)el.animate(frames,{duration:duration*speed,delay,fill:'backwards',easing:'cubic-bezier(.22,.74,.28,1)'})
 }
 play(fig.querySelector('polygon'),[{strokeDasharray:1,strokeDashoffset:1,fillOpacity:0},{strokeDasharray:1,strokeDashoffset:0,fillOpacity:1}],0,720)
 play(fig.querySelector('.structure'),[{opacity:0},{opacity:1}],390,420)
 play(fig.querySelector('.dim'),[{opacity:0},{opacity:1}],260,410)
 fig.querySelectorAll('.item').forEach((el,k)=>{
  const it=items[k],prior=old.get(it.id)||from.get(it.id)
  const end=el.getAttribute('transform')
  const css=s=>s.replace(/translate\((-?\d+) (-?\d+)\) rotate\((\d+)\)/,'translate($1px,$2px) rotate($3deg)')
  if(prior&&prior!==end&&elapsed>1350*speed){play(el,[{transform:css(prior)},{transform:css(end)}],elapsed/speed,330);return}
  const initial=from.get(it.id)||end
  play(el,[{opacity:0,transform:css(initial)+' translateY(14px) scale(.93)'},{opacity:1,transform:css(initial),offset:.36},{opacity:1,transform:css(end)}],635+k*54,from.size?860:470)
 })
 fig.querySelectorAll('.new,.diff').forEach(el=>play(el,[{opacity:.12,strokeWidth:5},{opacity:1,strokeWidth:18,offset:.46},{opacity:1,strokeWidth:11}],1190+items.length*48,580))
}
function outcome(p,r,i,failed,total){
 // в заголовке — только то, что требует внимания
 if(p?.reason)return 'Нет решения'
 if(!r)return failed?'Нет проверки':''
 if(!r.valid)return `Нарушений: ${r.violations.length}`
 return ''
}
function render(enter=false){
 const focus=document.activeElement.closest('.item')
 const focusKey=focus&&[focus.closest('article').dataset.v,focus.dataset.i]
 const data=current(),a=data?.a,three=document.body.dataset.mode==='3d'
 $('h1').textContent=active.title||a?.name||active.input.name||active.input.id||(active.endpoint==='interpret'?'Распознаём план…':'Строим квартиру…')
 if(!a||active.live){draft($('main'),active);$('#reports').replaceChildren();$('#area').textContent='';tools();return}
 const streamed=!!$('.draft svg[data-plan]')&&!enter
 const area=Math.abs(a.outline.reduce((sum,[x,y],j)=>{const [u,v]=a.outline[(j+1)%a.outline.length];return sum+x*v-y*u},0))/20000
 $('#area').textContent=`${active.endpoint||jobs.length>1?'':a.id+' · '}${area.toLocaleString('ru-RU')} м²${active.dirty?' · Черновик':''}`
 if(enter||!$('article')){
  $('main').innerHTML=variants.map((v,i)=>`<article data-v="${v}"><h2><b>${names[i]}</b><span></span></h2><figure>${three?'<div class="view-stage"></div><div class="view-status" role="status"></div>':''}</figure><div class="summary"></div></article>`).join('')
 }
 variants.forEach((v,i)=>{
  const data=sourceFor(v),a=data.a,live=data===active.live
  const el=$(`article[data-v=${v}]`),fig=el.querySelector('figure'),p=data.result[v],r=data.reports[v],bad=r?.violations.flatMap(t=>t.items)||[]
  const status=el.querySelector('h2 span')
  status.textContent=outcome(p,r,i,data.fail?.[v],a.furniture.length)
  status.setAttribute('aria-busy',!r&&!p?.reason&&!data.fail?.[v])
  status.classList.toggle('warning',!!p?.reason||r?.valid===false||!!data.fail?.[v])
  const firstIssue=r?.violations[0]
  const detail=firstIssue&&[...firstIssue.items.map(id=>describe(a,id)),firstIssue.message].join(' · ')
  const summary=el.querySelector('.summary')
  summary.textContent=p?.reason?'':detail||''
  let card=el.querySelector('.nosolve')
  if(p?.reason&&!live){
   if(!card){card=document.createElement('div');card.className='nosolve';el.append(card)}
   let drawing='';if(!i){try{drawing=`<div class="nosolve-plan">${plan(a,data.result,false,false,[],-1,data.appearances)}</div>`}catch{}}
   card.innerHTML=`${drawing}<b>${i?'Перепланировку подобрать не удалось':'Расстановку подобрать не удалось'}</b><p>${esc(p.reason)}</p><small>Что можно сделать: уберите часть мебели, сделайте комнату просторнее или передвиньте окно и дверь. Затем нажмите «Изменить план» в меню ☰.</small>`
  }else card?.remove()
  summary.classList.toggle('warning',!!summary.textContent)
  if(active.endpoint==='interpret'&&!live&&p?.reason)return reviewPlan(fig,summary,a,i===1)
  if(three){
   if(!fig.querySelector('.view-stage'))fig.innerHTML='<div class="view-stage"></div><div class="view-status" role="status"></div>'
   fig.hidden=!!p?.reason
   return
  }
  const positions=f=>new Map([...f.querySelectorAll('.item')].map(node=>[node.dataset.id,node.getAttribute('transform')]))
  const first=!fig.firstChild,old=positions(fig)
  if(!drag||drag.v!==v){
   fig.style.setProperty('--wall',data.wallColor||'')
   fig.innerHTML=plan(a,data.result,i===1,false,bad,selected?.v===v?selected.i:-1,data.appearances)
   fig.querySelectorAll('.item').forEach((el,k)=>{
    el.dataset.id=p.items[k].id
    if(live||v==='base'){el.removeAttribute('tabindex');el.removeAttribute('role');el.style.pointerEvents='none'}
   })
   if(first)fig.dataset.start=performance.now()
   if(first&&!streamed)assemble(fig,p?.items||[],old,i?positions($('figure')):new Map(),performance.now()-Number(fig.dataset.start),$('main').classList.contains('back'))
   fig.dataset.live=live
   fig.querySelector('.furn').style.pointerEvents=live||v==='base'?'none':''
  }
 })
 $('#reports').innerHTML=variants.map((v,i)=>{
  const details=report(sourceFor(v),v)
  return details?`<div><h2>${names[i]}</h2>${details}</div>`:''
 }).join('')+comparison()
 tools()
 if(focusKey&&!enter)$(`article[data-v=${focusKey[0]}] [data-i="${focusKey[1]}"]`)?.focus({preventScroll:true})
}
$('#replay').onclick=()=>{$('main').classList.remove('back');render(true)}
function scale(z){
 zoom=Math.min(250,Math.max(75,z));$('#fit').textContent=zoom+'%';$('main').style.setProperty('--zoom',zoom+'%')
 document.querySelectorAll('figure').forEach(el=>{el.scrollLeft=(el.scrollWidth-el.clientWidth)/2;el.scrollTop=(el.scrollHeight-el.clientHeight)/2})
}
$('#plus').onclick=()=>scale(zoom+25);$('#minus').onclick=()=>scale(zoom-25);$('#fit').onclick=()=>scale(100)
document.querySelectorAll('aside input').forEach(el=>el.onchange=()=>{
 document.body.classList.toggle('no'+el.value,!el.checked)
 if(el.value==='furn')clearSelection()
})
function clearSelection(){selected=null;$('.chosen')?.classList.remove('chosen');view.select(null);tools()}
function tools(){
 $('#rotate').hidden=!selected
 const it=selected&&active.work.result[selected.v].items[selected.i]
 $('#rotate').title=it?`${describe(active.work.a,it.id)} · ${it.x}, ${it.y} см · ${it.angle}°`:''
 phone.update(active,it)
 if(drag)return
 view.sync(phone.variant(),selected)
 command.update(active)
 updateEstimate(active)
 if($('#share').nextElementSibling!==$('#apartments'))$('#apartments').before($('#share'))
 updateProposal(active)
 const editingJob=active
 updateRedraw(active,async file=>{
  const [apartment]=JSON.parse((await file.text()).replace(/^\uFEFF/,'')).apartments
  if(active===editingJob&&!busy)await run([editingJob],apartment)
 })
 const data=current()
 for(const input of document.querySelectorAll('.wall-color input')){
  input.disabled=!active?.work||!!active.live||(view.fullscreenVariant()||phone.variant())==='base'
  input.value=data?.wallColor||'#283331'
 }
 if(!it)product.hide()
 else product.show(data.a.furniture.find(f=>f.id===it.id),data.appearances?.[it.id],view.container())
}
async function check(v){
 if(v!=='remodel')return
 const j=active,data=j.work
 data.checks??={};data.fail??={};data.checks[v]?.abort();const req=data.checks[v]=new AbortController()
 data.fail[v]='';data.reports[v]=null;j.dirty=true;view.reload(v);progress();render()
 try{const r=await validate(data.a,v,data.result[v],req.signal);if(!req.signal.aborted)data.reports[v]=r}
 catch(e){if(!req.signal.aborted)data.fail[v]=message(e)}
 if(!req.signal.aborted&&active===j&&current()===data){render();view.report(v)}
}
$('#reports').onclick=e=>{if(e.target.dataset.check)check(e.target.dataset.check)}
function select(el){
 $('main').getAnimations({subtree:true}).forEach(a=>a.cancel())
 selected={v:el.closest('article').dataset.v,i:+el.dataset.i};$('.chosen')?.classList.remove('chosen');el.classList.add('chosen');tools();return active.work.result[selected.v].items[selected.i]
}
function move(key){
 const it=active.work.result[selected.v].items[selected.i]
 phone.remember(selected,it)
 if(key==='r')it.angle=(it.angle+90)%360
 else{const [dx,dy]={ArrowUp:[0,10],ArrowDown:[0,-10],ArrowLeft:[-10,0],ArrowRight:[10,0]}[key];it.x+=dx;it.y+=dy}
 check(selected.v)
}
$('#rotate').onclick=()=>move('r')
$('main').onkeydown=e=>{
 const el=e.target.closest('article[data-v=remodel] .item');if(!el||active.live)return
 if(['Enter',' ','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','r','к'].includes(e.key)){
  e.preventDefault();select(el);if(!['Enter',' '].includes(e.key))move(e.key.startsWith('Arrow')?e.key:'r')
 }
}
const point=(e,el)=>new DOMPoint(e.clientX,e.clientY).matrixTransform(el.parentNode.getScreenCTM().inverse())
$('main').onpointerdown=e=>{
 const el=e.target.closest('article[data-v=remodel] .item');if(!el||active.live||drag||e.button!==0||!e.isPrimary)return
 drag={el,id:e.pointerId,startX:e.clientX,startY:e.clientY,start:point(e,el),transform:el.getAttribute('transform')}
 const it=select(el);el.setPointerCapture(e.pointerId);Object.assign(drag,{it,v:selected.v,x:it.x,y:it.y})
}
$('main').onpointermove=e=>{
 if(!drag||!drag.el.hasPointerCapture(e.pointerId))return
 const {el,start,x,y,it,transform}=drag,p=point(e,el),dx=Math.round((p.x-start.x)/10)*10,dy=Math.round((p.y-start.y)/10)*10
 if(e.pointerType==='touch'){
  if(!drag.moved&&Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)<5)return
  drag.moved=true;phone.magnify(el,e)
 }
 it.x=x+dx;it.y=y+dy;el.setAttribute('transform',`translate(${dx} ${dy}) ${transform}`);tools()
}
$('main').onpointerup=$('main').onpointercancel=$('main').onlostpointercapture=e=>{
 if(drag?.id!==e.pointerId)return
 const {it,x,y,v}=drag;drag=null
 const cancel=phone.release(e)
 if(e.type!=='pointerup'||cancel){it.x=x;it.y=y;render()}
 else if(it.x!==x||it.y!==y){phone.remember(selected,{x,y,angle:it.angle});check(v)}
 else tools()
}
const product=setupProduct({onClose:clearSelection,onColor:hex=>applyFinish(hex),onReplace:p=>applyFinish(p.hex,p)})
function applyFinish(hex,model,id=active.work.result[selected.v].items[selected.i].id){
 const data=active.work
 const finishes=data.appearances??=Object.create(null)
 finishes[id]={...finishes[id],hex}
 if(model){
  finishes[id].product=model
  data.a.furniture.find(f=>f.id===id).size=[...model.size]
  check('remodel')
 }else{
  view.setColor(id,hex);active.dirty=true;progress();render()
 }
}
const view=setupView(v=>sourceFor(v,active?.live?null:active?.work),{
 variant:()=>selected?.v||phone.variant(),
 selectedId:()=>selected&&active.work.result[selected.v].items[selected.i].id,
 onSelect(v,id){
  const i=v==='remodel'?active.work.result[v].items.findIndex(it=>it.id===id):-1
  selected=i<0?null:{v,i};tools()
 },
 onBack(v){phone.show(v);render()},
 async onMove(v,id,x,y,signal){
  const data=active.work,plan=structuredClone(data.result[v]),i=plan.items.findIndex(it=>it.id===id)
  const it=data.result[v].items[i]
  Object.assign(plan.items[i],{x:Math.round(x/10)*10,y:Math.round(y/10)*10})
  try{
   const report=await validate(data.a,v,plan,signal)
   if(signal.aborted||current()!==data)return
   if(!report.valid)return report.violations[0]?.message||'Положение недопустимо'
   data.checks?.[v]?.abort();if(data.fail)data.fail[v]=''
   phone.remember({v,i},it);Object.assign(it,plan.items[i]);data.reports[v]=report
   active.dirty=true;progress();render()
  }catch(e){return message(e)}
 }
})
function applyWallColor(hex){
 active.work.wallColor=hex
 active.dirty=true;view.setWallColor(hex);progress();render()
}
for(const parent of [$('#panel'),$('.view-head')]){
 const label=document.createElement('label');label.className='wall-color'
 label.innerHTML='<input type="color" value="#283331" aria-label="Цвет стен">Стены'
 parent.append(label)
 label.firstChild.oninput=e=>{
  if(!active?.work||active.live)return
  applyWallColor(e.target.value)
 }
}
const command=setupCommand({phone,variants,names,message,
 editing:()=>!!drag||!!document.querySelector('dialog[open]'),
 changeVariant(v){phone.show(v);clearSelection()},
 applied(j,v,swatches,resized){
  if(active!==j)return
  if(selected?.v===v)selected=null
  const data=j.work,finishes=data.appearances??=Object.create(null)
  for(const id of resized.keys())if(finishes[id])delete finishes[id].product
  for(const {id,hex} of swatches){
   if(id===null){data.wallColor=hex;view.setWallColor(hex)}
   else{finishes[id]={...finishes[id],hex};view.setColor(id,hex)}
  }
  progress();render()
 }
})
const home=mountStart({onFile:file=>start(file),onDemo:()=>start(),onReady:restore,
 hasPersonal:()=>uploads.length>0,
 onPersonal:openPersonal,
 onCreate:(endpoint,body)=>start(null,endpoint,body)})
const newProject=document.createElement('button')
newProject.id='new-project'
newProject.textContent='Новый проект'
newProject.onclick=()=>home.show()
$('#save').after(newProject)
setupCollection(()=>active,({title,data,received})=>{
 if(jobs.some(unsaved)&&!confirm('Закрыть текущие проекты? Несохранённые правки будут потеряны.'))return false
 const {original,work,appearances,wallColor}=data
 const savedData=JSON.stringify(data),dirty=!!wallColor||!!Object.keys(appearances).length||JSON.stringify(original)!==JSON.stringify(work)
 original.reports={};work.reports={};work.appearances=appearances;work.wallColor=wallColor
 const job={input:original.a,original,work,title,received,dirty,savedData}
 try{sessionStorage.removeItem('metrazh.session')}catch{}
 display([job],null,job)
 if(location.hash.startsWith('#plan='))history.replaceState(null,'',location.pathname+location.search)
 const {signal}=controller
 for(const [state,v] of [[original,'base'],[original,'remodel'],[work,'remodel']]){
  const p=state.result[v]
  if(p.reason)continue
  validate(state.a,v,p,signal).then(report=>{
   if(!signal.aborted&&!state.checks?.[v])state.reports[v]=report
  }).catch(()=>{(state.fail??={})[v]='Не удалось проверить план.'}).finally(()=>{
   if(active===job&&!signal.aborted){render();view.report(v)}
  })
 }
})

const menus=document.querySelectorAll('details.dropdown')
function closeMenu(menu){
 menu.open=false
 menu.querySelector('summary').focus({preventScroll:true})
}
for(const menu of menus){
 menu.addEventListener('focusout',e=>{
  if(e.relatedTarget&&!menu.contains(e.relatedTarget))menu.open=false
 })
 menu.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&menu.open){e.preventDefault();closeMenu(menu)}
 })
}
document.addEventListener('click',e=>{
 for(const menu of menus){
  if(!menu.open)continue
  if(!menu.contains(e.target))menu.open=false
  else if(e.target.closest('nav button,#edit,#reset,#open,#save,#new-project,#replay,#view3d,#estimate-actions button'))closeMenu(menu)
 }
},true)

// Клик по названию: спросить, что сделать с текущим проектом
{
 const dlg=document.createElement('dialog');dlg.id='leave'
 dlg.innerHTML=`<h2>Вернуться на главную?</h2><p>Загруженные файлы останутся в браузере. Несохранённые правки могут пропасть.</p><div><button class="primary" value="stay">Остаться</button><button value="save">Скачать и выйти</button><button value="leave">Просто выйти</button></div>`
 document.body.append(dlg)
 dlg.onclick=e=>{
  if(e.target===dlg){
   const {left,right,top,bottom}=dlg.getBoundingClientRect()
   if(e.clientX<left||e.clientX>=right||e.clientY<top||e.clientY>=bottom)dlg.close()
   return
  }
  const v=e.target.closest('button')?.value;if(!v)return
  dlg.close()
  if(v==='save'&&!$('#save').disabled)downloadJSON()
  if(v!=='stay'){try{sessionStorage.removeItem('metrazh.session')}catch{};home.show()}
 }
 const logo=document.querySelector('header strong');logo.style.cursor='pointer';logo.tabIndex=0;logo.setAttribute('role','button')
 const ask=()=>{if(jobs?.length)dlg.showModal();else home.show()}
 logo.onclick=ask;logo.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();ask()}}
}
