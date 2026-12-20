import {plan,esc} from './plans.js'
import {solve,validate} from './api.js'
import {edit,types} from './editor.js'
import {mountStart} from './start.js'
import {setupView} from './view.js'

const $=s=>document.querySelector(s), variants=['base','remodel'], names=['Без перепланировки','Перепланировка']
let jobs=[],active,controller,selected,zoom=100,drag,busy=false
const current=()=>active.live||active.work
const label=j=>j.error?'Ошибка':j.phase||(!j.work?'В очереди':variants.some(v=>j.work.result[v].reason)?'Есть отказ':'Готово')
const message=e=>e.name==='TimeoutError'?'Сервер не ответил за 60 секунд':e.name==='TypeError'?'Не удалось получить данные сервера':e.message

function progress(){
 refreshView()
 const ready=jobs.filter(j=>j.original).length,errors=jobs.filter(j=>j.error).length
 const source=jobs[0]?.source
 $('#progress').textContent=[source,busy&&`${ready} из ${jobs.length}`,errors&&`Ошибок: ${errors}`].filter(Boolean).join(' · ')
 if(busy){const bar=document.createElement('progress');bar.max=jobs.length;bar.value=jobs.filter(j=>j.original||j.error).length;bar.setAttribute('aria-label','Обработано квартир');$('#progress').append(bar)}
 $('#save').disabled=!jobs.length||ready!==jobs.length
 $('#edit').disabled=busy||!active?.work
 $('#replay').disabled=!active?.work||!!active.live
 $('#reset').hidden=!active?.dirty
 $('#reset').disabled=!!active?.live
 jobs.forEach((j,i)=>{
  const b=$('nav').children[i],state=label(j),a=j.live?.a||j.work?.a||j.input
  b.title=[a.id,a.name].filter(Boolean).join(' · ')||'Новая квартира'
  if(state!=='Готово')b.title+=' · '+state
  b.setAttribute('aria-label',b.title)
  b.querySelector('span').textContent=a.id||'…'
  b.querySelector('small').textContent=j.error||(!j.phase&&j.work)?'':state
  b.classList.toggle('failed',!!j.error);b.classList.toggle('pending',!!j.phase);b.setAttribute('aria-current',j===active)
  b.classList.toggle('waiting',!j.work&&!j.phase&&!j.error);b.classList.toggle('partial',state==='Есть отказ')
  if(j.work&&!b.querySelector('svg'))b.insertAdjacentHTML('afterbegin',plan(j.work.a,{},false,true))
 })
 $('#error').innerHTML=active.error?`${esc(active.error)} <button id="retry" ${busy?'disabled':''}>Повторить</button>`:''
 if($('#retry'))$('#retry').onclick=()=>run([active],active.retry)
}
function choose(j){
 $('main').classList.toggle('back',jobs.indexOf(j)<jobs.indexOf(active))
 active=j;selected=drag=null;scale(100);progress();render(true)
 const b=$('nav').children[jobs.indexOf(j)]
 if(b.offsetLeft+b.offsetWidth>$('nav').scrollLeft+$('nav').clientWidth||b.offsetLeft<$('nav').scrollLeft)$('nav').scrollLeft=b.offsetLeft-30
}
async function run(list,edited){
 const {signal}=controller;busy=true
 for(const j of list){
  const a=edited||j.input
  const endpoint=j.original?'solve':j.endpoint||'solve'
  j.phase='Подключение';j.error='';j.retry=a;j.live={result:{},reports:{}}
  if(active===j){selected=drag=null;render()}progress()
  try{
   const data=await solve(a,signal,m=>{
    if(signal.aborted)return
    if(m.type==='apartment'){
     j.live.a=m.apartment
    }
    if(m.type==='search')j.phase=m.variant==='base'?'Расстановка':'Перепланировка'
    if(['preview','variant'].includes(m.type)&&variants.includes(m.variant)){
     j.live.result[m.variant]=m.plan;j.live.reports[m.variant]=m.report
    }
    if(active===j)render()
    progress()
   },endpoint)
   if(signal.aborted)return
   const apartment=data.apartment||a
   if(data.apartment){j.input=apartment;j.retry=apartment;$('#notice').textContent=data.warnings?.join(' ')||''}
   if(!j.original)j.original={a:apartment,...data}
   j.dirty=j.original.a!==apartment;j.work=structuredClone({a:apartment,...data})
  }catch(e){if(signal.aborted)return;j.error=message(e)}
  j.live=null;j.phase='';progress();if(active===j)render()
 }
 busy=false;progress()
}
async function start(file,endpoint,body){
 try{
  if(file?.size>5000000)throw Error('Файл больше 5 МБ')
   const batch=endpoint?{version:1,unit:'cm',grid:10,apartments:[body]}:file?JSON.parse(await file.text()):await (await fetch('/docs/Metrazh_Start_Data/batch.json',{signal:AbortSignal.timeout(8000)})).json()
  const a=batch.apartments
   if(!endpoint&&(batch.version!==1||batch.unit!=='cm'||batch.grid!==10||!Array.isArray(a)||!a.length||a.length>10||a.some(x=>typeof x?.id!=='string'||!x.id.trim())||new Set(a.map(x=>x.id)).size!==a.length))throw Error('Нужен batch.json версии 1: от 1 до 10 квартир с разными ID, сетка 10 см.')
   home.hide()
  controller?.abort();controller=new AbortController();$('#notice').textContent=''
   jobs=a.map(input=>({input,endpoint,source:endpoint?'Мой проект':file?.name||''}))
  $('nav').replaceChildren(...jobs.map(j=>{
    const b=document.createElement('button');b.innerHTML='<span></span><small></small>';b.onclick=()=>choose(j);return b
  }))
  choose(jobs[file?0:Math.min(1,jobs.length-1)]);await run(jobs)
  }catch(e){const msg=e instanceof SyntaxError?'Не удалось прочитать JSON. Проверьте файл.':message(e);$('#notice').textContent=msg;throw Error(msg)}
}
$('#open').onclick=()=>$('#file').click()
$('#file').onchange=e=>{if(e.target.files.length)start(e.target.files[0]);e.target.value=''}
$('#save').onclick=()=>{
 const link=document.createElement('a');link.download='results.json'
 link.href=URL.createObjectURL(new Blob([JSON.stringify({results:jobs.map(j=>j.original.result)},null,2)],{type:'application/json'}));link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000)
}
$('#edit').onclick=()=>edit(active.work.a,a=>run([active],a))
$('#reset').onclick=()=>{active.work=structuredClone(active.original);active.dirty=false;active.error='';selected=drag=null;render();progress()}

function describe(a,id){const f=a.furniture.find(x=>x.id===id);return f?`${f.name} (${id})`:id}
function report(data,v){
 const {a,reports,result}=data,r=reports[v],p=result[v]
 if(!a||!p)return ''
 if(p.reason)return `<p class="warning">${esc(p.reason)}</p>`+a.furniture.filter(f=>p.reason.split(/[^\p{L}\d_-]+/u).includes(f.id)).map(f=>`${esc(f.name)} · ${f.size.join(' × ')} см`).join(', ')
 if(data.fail?.[v])return `<p class="warning">${esc(data.fail[v])} <button data-check="${v}">Проверить ещё раз</button></p>`
 if(!r)return data===active.live?'Ищем расстановку…':'Проверяем план…'
 const issues=r.violations.map(t=>`<p class="warning">${esc(t.items.map(id=>describe(a,id)).join(', '))} ${esc(t.message)}</p>`).join('')
 return issues
}
function comparison(data){
 const columns=variants.map((v,i)=>{
  const plan=data.result[v],report=data.reports[v]
  const wishes=plan&&!plan.reason?report?.wishes:null
  const score=wishes?.length?`<small>${wishes.filter(t=>t.met).length} из ${wishes.length}</small>`:''
  return {title:names[i].replace('планиров','&shy;плани&shy;ров'),score,byId:new Map(wishes?.map(t=>[t.id,t]))}
 })
 const ids=new Set(columns.flatMap(c=>[...c.byId.keys()]))
 if(!ids.size)return ''
 const rows=[...ids].map(id=>{
  const w=data.a.wishes.find(x=>x.id===id)
  const title=w?`${types[w.type]}: ${w.items.map(item=>describe(data.a,item)).join(', ')}`:id
  const cells=columns.map(c=>{
   const t=c.byId.get(id)
   if(!t)return '<td aria-label="Нет оценки">—</td>'
   const detail=t.met&&w?'':`<small>${esc(t.message)}</small>`
   return `<td class="${t.met?'met':'miss'}"><b role="img" aria-label="${t.met?'Выполнено':'Не выполнено'}">${t.met?'✓':'×'}</b>${detail}</td>`
  })
  return `<tr><th scope="row">${esc(title)}</th>${cells.join('')}</tr>`
 })
 return `<table><thead><tr><th scope="col">Пожелания</th>${columns.map(c=>`<th scope="col">${c.title}${c.score}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`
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
function render(enter=false){
 const focus=document.activeElement.closest('.item')
 const focusKey=focus&&[focus.closest('article').dataset.v,focus.dataset.i]
 const data=current(),a=data?.a
 $('h1').textContent=a?.name||active.input.name||active.input.id||(active.endpoint==='interpret'?'Распознаём план…':'Строим квартиру…')
 if(!a){$('main').textContent=active.error?'План недоступен':label(active)+'…';$('#reports').replaceChildren();$('#area').textContent='';tools();return}
 const area=Math.abs(a.outline.reduce((sum,[x,y],j)=>{const [u,v]=a.outline[(j+1)%a.outline.length];return sum+x*v-y*u},0))/20000
 $('#area').textContent=`${a.id} · ${area.toLocaleString('ru-RU')} м²${active.dirty?' · Черновик':''}`
 if(enter||!$('article')){
  $('main').innerHTML=variants.map((v,i)=>`<article data-v="${v}"><h2>${names[i]}<span></span></h2><figure></figure><div class="summary"></div></article>`).join('')
 }
 variants.forEach((v,i)=>{
  const el=$(`article[data-v=${v}]`),fig=el.querySelector('figure'),p=data.result[v],r=data.reports[v],bad=r?.violations.flatMap(t=>t.items)||[]
  const status=el.querySelector('h2 span');status.textContent=p?.reason?'Нет решения':!r?data.fail?.[v]?'Нет проверки':active.phase||'Проверка…':!r.valid?`Нарушений: ${r.violations.length}`:p.items.length<a.furniture.length?`Мебель ${p.items.length}/${a.furniture.length}`:''
  status.classList.toggle('warning',!!p?.reason||r?.valid===false||!!data.fail?.[v])
  const summary=el.querySelector('.summary');summary.textContent=p?.reason||r?.violations[0]?.message||(!p?'':i?`Демонтаж: ${p.remove?.length||0} · Монтаж: ${p.add?.length||0}`:'');summary.classList.toggle('warning',!!p?.reason||r?.valid===false)
  const positions=f=>new Map([...f.querySelectorAll('.item')].map(node=>[node.dataset.id,node.getAttribute('transform')]))
  const first=!fig.firstChild,old=positions(fig)
  if(!drag||drag.v!==v){
   fig.innerHTML=plan(a,data.result,i===1,false,bad,selected?.v===v?selected.i:-1)
   fig.querySelectorAll('.item').forEach((el,k)=>{el.dataset.id=p.items[k].id;if(active.live)el.tabIndex=-1})
   if(first)fig.dataset.start=performance.now()
   if(first||active.live||fig.dataset.live==='true')assemble(fig,p?.items||[],old,i?positions($('figure')):new Map(),performance.now()-Number(fig.dataset.start),$('main').classList.contains('back'))
   fig.dataset.live=!!active.live
   fig.querySelector('.furn').style.pointerEvents=active.live?'none':''
  }
 })
 $('#reports').innerHTML=variants.map((v,i)=>{
  const details=report(data,v)
  return details?`<div><h2>${names[i]}</h2>${details}</div>`:''
 }).join('')+comparison(data)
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
 if(el.value==='furn'){selected=null;tools()}
})
function tools(){
 $('#rotate').hidden=!selected
 const it=selected&&active.work.result[selected.v].items[selected.i]
 $('#hint').textContent=it?`${describe(active.work.a,it.id)} · ${it.x}, ${it.y} см · ${it.angle}°`:''
}
async function check(v){
 const j=active,data=j.work
 data.checks??={};data.fail??={};data.checks[v]?.abort();const req=data.checks[v]=new AbortController()
 data.fail[v]='';data.reports[v]=null;j.dirty=true;progress();render()
 try{const r=await validate(data.a,v,data.result[v],req.signal);if(!req.signal.aborted)data.reports[v]=r}
 catch(e){if(!req.signal.aborted)data.fail[v]=message(e)}
 if(!req.signal.aborted&&active===j&&current()===data)render()
}
$('#reports').onclick=e=>{if(e.target.dataset.check)check(e.target.dataset.check)}
function select(el){
 $('main').getAnimations({subtree:true}).forEach(a=>a.cancel())
 selected={v:el.closest('article').dataset.v,i:+el.dataset.i};$('.chosen')?.classList.remove('chosen');el.classList.add('chosen');tools();return active.work.result[selected.v].items[selected.i]
}
function move(key){
 const it=active.work.result[selected.v].items[selected.i]
 if(key==='r')it.angle=(it.angle+90)%360
 else{const [dx,dy]={ArrowUp:[0,10],ArrowDown:[0,-10],ArrowLeft:[-10,0],ArrowRight:[10,0]}[key];it.x+=dx;it.y+=dy}
 check(selected.v)
}
$('#rotate').onclick=()=>move('r')
$('main').onkeydown=e=>{
 const el=e.target.closest('.item');if(!el||active.live)return
 if(['Enter',' ','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','r','к'].includes(e.key)){
  e.preventDefault();select(el);if(!['Enter',' '].includes(e.key))move(e.key.startsWith('Arrow')?e.key:'r')
 }
}
const point=(e,el)=>new DOMPoint(e.clientX,e.clientY).matrixTransform(el.parentNode.getScreenCTM().inverse())
$('main').onpointerdown=e=>{
 const el=e.target.closest('.item');if(!el||active.live||drag||e.button!==0)return
 const it=select(el);el.setPointerCapture(e.pointerId);drag={el,it,v:selected.v,start:point(e,el),x:it.x,y:it.y,transform:el.getAttribute('transform')}
}
$('main').onpointermove=e=>{
 if(!drag||!drag.el.hasPointerCapture(e.pointerId))return
 const {el,start,x,y,it,transform}=drag,p=point(e,el),dx=Math.round((p.x-start.x)/10)*10,dy=Math.round((p.y-start.y)/10)*10
 it.x=x+dx;it.y=y+dy;el.setAttribute('transform',`translate(${dx} ${dy}) ${transform}`);tools()
}
$('main').onpointerup=$('main').onpointercancel=e=>{
 if(!drag)return
 const {it,x,y,v}=drag;drag=null
 if(e.type==='pointercancel'){it.x=x;it.y=y;render()}else if(it.x!==x||it.y!==y)check(v)
}
const refreshView=setupView(()=>active?.live?null:active?.work)
const home=mountStart({onFile:file=>start(file),onDemo:()=>start(),onCreate:(endpoint,body)=>start(null,endpoint,body)})
const newProject=document.createElement('button')
newProject.textContent='Новый проект'
newProject.onclick=()=>home.show()
$('header').append(newProject)
